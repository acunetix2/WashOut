import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { dash } from '@better-auth/infra';
import { betterAuth } from 'better-auth';
import { bearer, emailOTP, phoneNumber } from 'better-auth/plugins';
import type { Deps } from './context.ts';

export const CODE_MINUTES = 5;
const CODE_ATTEMPTS = 5;
export const SESSION_DAYS = 30;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const PLACEHOLDER_EMAIL = '@phone.washout.invalid';

export const keyedHash = (deps: Deps, value: string) => createHmac('sha256', deps.authSecret).update(value).digest('hex');

async function sendPhoneCode(deps: Deps, phone: string) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await deps.pool.query('INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1,$2,$3)',
    [phone, keyedHash(deps, `${phone}:${code}`), new Date(deps.now().getTime() + CODE_MINUTES * 60_000)]);
  await deps.sms(phone, `Your WashOut code is ${code}. It expires in ${CODE_MINUTES} minutes. Do not share it.`);
}

async function usePhoneCode(deps: Deps, phone: string, code: string) {
  // Count the attempt before comparing, so parallel guesses cannot pass the limit.
  const { rows } = await deps.pool.query(
    `UPDATE otp_codes SET attempts = attempts + 1
     WHERE id = (SELECT id FROM otp_codes WHERE phone = $1 ORDER BY created_at DESC LIMIT 1)
       AND consumed_at IS NULL AND expires_at > $2 AND attempts < $3
     RETURNING id, code_hash`, [phone, deps.now(), CODE_ATTEMPTS]);
  if (!rows[0] || !timingSafeEqual(Buffer.from(rows[0].code_hash), Buffer.from(keyedHash(deps, `${phone}:${code}`)))) return false;
  const used = await deps.pool.query('UPDATE otp_codes SET consumed_at = $2 WHERE id = $1 AND consumed_at IS NULL', [rows[0].id, deps.now()]);
  return used.rowCount === 1;
}

const EMAILS: Record<string, [subject: string, text: string]> = {
  'sign-in': ['Your WashOut code', 'Use this code to continue in WashOut.'],
  'forget-password': ['Reset your WashOut password', 'Use this code to choose a new password.'],
  'change-email': ['Confirm your email for WashOut', 'Use this code to add this email to your WashOut account.'],
};

const dates = { createdAt: 'created_at', updatedAt: 'updated_at' };

export function createAuth(deps: Deps) {
  return betterAuth({
    appName: 'WashOut',
    baseURL: deps.publicUrl ?? 'http://localhost:4000',
    basePath: '/api/auth',
    secret: deps.authSecret,
    database: deps.pool,
    telemetry: { enabled: false },
    logger: { level: 'error', disabled: !!deps.quiet },
    advanced: { database: { generateId: 'uuid' } },
    user: { modelName: 'users', fields: { emailVerified: 'email_verified', ...dates } },
    session: {
      modelName: 'auth_sessions', expiresIn: SESSION_DAYS * 86_400,
      fields: { userId: 'user_id', expiresAt: 'expires_at', ipAddress: 'ip_address', userAgent: 'user_agent', ...dates },
    },
    account: {
      modelName: 'auth_accounts', encryptOAuthTokens: true,
      fields: {
        userId: 'user_id', accountId: 'account_id', providerId: 'provider_id', accessToken: 'access_token', refreshToken: 'refresh_token', idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at', refreshTokenExpiresAt: 'refresh_token_expires_at', ...dates,
      },
    },
    verification: { modelName: 'auth_verifications', fields: { expiresAt: 'expires_at', ...dates } },
    emailAndPassword: {
      enabled: true,
      // Accounts are only created after the email code is entered, so nobody can reserve someone else's email.
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN, maxPasswordLength: PASSWORD_MAX, revokeSessionsOnPasswordReset: true,
    },
    socialProviders: deps.google ? { google: { clientId: deps.google.clientIds, ...(deps.google.verifyIdToken && { verifyIdToken: deps.google.verifyIdToken }) } } : {},
    plugins: [
      bearer(),
      phoneNumber({
        // The code Better Auth makes is not used: ours is stored hashed and its limits are covered by our tests.
        sendOTP: ({ phoneNumber: phone }) => sendPhoneCode(deps, phone),
        verifyOTP: ({ phoneNumber: phone, code }) => usePhoneCode(deps, phone, code),
        signUpOnVerification: { getTempEmail: () => randomUUID() + PLACEHOLDER_EMAIL, getTempName: () => '' },
        schema: { user: { fields: { phoneNumber: 'phone', phoneNumberVerified: 'phone_verified' } } },
      }),
      emailOTP({
        otpLength: 6, expiresIn: CODE_MINUTES * 60, allowedAttempts: CODE_ATTEMPTS, changeEmail: { enabled: true },
        storeOTP: { hash: async (code) => keyedHash(deps, code) },
        sendVerificationOTP: async ({ email, otp, type }) => {
          const [subject, text] = EMAILS[type] ?? EMAILS['sign-in']!;
          await deps.email(email, subject, `${text}\n\nYour WashOut code is ${otp}. It expires in ${CODE_MINUTES} minutes. Do not share it.\n\nIf you did not ask for this, ignore this email.`);
        },
      }),
      // Sends sign-in events and account data to dash.better-auth.com, so it stays off until a key is set.
      ...(deps.betterAuthApiKey ? [dash({ apiKey: deps.betterAuthApiKey })] : []),
    ],
  });
}
export type Auth = ReturnType<typeof createAuth>;
