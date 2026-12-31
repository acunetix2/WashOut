import { randomBytes } from 'node:crypto';
import { APIError } from 'better-auth/api';
import { Router, type CookieOptions, type Request, type RequestHandler, type Response } from 'express';
import { SignJWT, decodeJwt, jwtVerify } from 'jose';
import { z } from 'zod';
import { type Auth, PASSWORD_MAX, PASSWORD_MIN, PLACEHOLDER_EMAIL, SESSION_DAYS, keyedHash } from '../lib/betterAuth.ts';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction, sendMail } from '../lib/context.ts';
import { alreadyJoinedMail, accountDeletedMail, emailChangedMail, passwordChangedMail } from '../lib/emailTemplate.ts';
import { ApiError } from '../lib/errors.ts';
import { dropPictures, pictureBody, pictureOf, savePicture } from '../lib/pictures.ts';
import { phoneSchema } from '../lib/phone.ts';
import { adminAbilities } from '../lib/adminAccess.ts';
import { deleteAccount, refuseIfBusy } from '../lib/deleteAccount.ts';
import { rateLimit } from '../lib/rateLimit.ts';

const RESEND_SECONDS = 60;
const ACCESS_MINUTES = 15;
const COOKIE = 'washout_session';
export const PRIVACY_VERSION = '2026-12-draft';

export interface AuthUser { id: string; phone: string | null; platformRole: string | null; sessionId: string }
declare global {
  namespace Express { interface Request { user?: AuthUser } }
}

const key = (deps: Deps) => new TextEncoder().encode(deps.authSecret);
const signedOut = () => new ApiError(401, 'SIGNED_OUT', 'Please sign in again.');
const wrongCode = () => new ApiError(400, 'WRONG_CODE', 'That code is wrong or has expired. Check it or ask for a new one.');

const emailSchema = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'))
  .refine((e) => !e.endsWith(PLACEHOLDER_EMAIL), 'Enter a valid email address.');
const codeSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.');
const nameSchema = z.string().trim().min(2, 'Enter your name.').max(80);
const passwordSchema = z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters for the password.`).max(PASSWORD_MAX, 'That password is too long.');

export function requireUser(deps: Deps): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw signedOut();
    let id: string, sessionId: string;
    try {
      const { payload } = await jwtVerify(token, key(deps), { algorithms: ['HS256'], audience: 'washout', currentDate: deps.now() });
      id = payload.sub!; sessionId = payload.sid as string;
      if (!sessionId) throw signedOut();
    } catch {
      throw signedOut();
    }
    // The session is checked on every request, so logging out or resetting the password works at once.
    const { rows } = await deps.pool.query(
      `SELECT u.id, u.phone, u.platform_role AS "platformRole", s.id AS "sessionId" FROM users u JOIN auth_sessions s ON s.user_id = u.id
       WHERE u.id = $1 AND s.id = $2 AND s.expires_at > $3 AND u.status = 'active'`, [id, sessionId, deps.now()]);
    if (!rows[0]) throw signedOut();
    req.user = rows[0];
    next();
  };
}
export const userOf = (req: Request) => req.user!;

/** Car washes need a number they can reach, so vehicles and bookings wait for a verified phone. */
export const requirePhone: RequestHandler = (req, _res, next) => {
  if (!userOf(req).phone) throw new ApiError(403, 'PHONE_REQUIRED', 'Add your phone number first.');
  next();
};

async function issueTokens(deps: Deps, db: Db, userId: string, sessionId: string) {
  const now = deps.now(), expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  const refreshToken = randomBytes(32).toString('base64url');
  await db.query('UPDATE auth_sessions SET expires_at = $2, updated_at = $3 WHERE id = $1', [sessionId, expires, now]);
  await db.query('INSERT INTO refresh_tokens (user_id, session_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)',
    [userId, sessionId, keyedHash(deps, refreshToken), expires]);
  const seconds = Math.floor(now.getTime() / 1000);
  const accessToken = await new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setAudience('washout')
    .setIssuedAt(seconds).setExpirationTime(seconds + ACCESS_MINUTES * 60).sign(key(deps));
  return { accessToken, refreshToken };
}

export async function getMe(deps: Deps, db: Db, id: string) {
  const { rows } = await db.query(
    `SELECT u.id, u.phone, CASE WHEN u.email_verified THEN u.email END AS email, p.full_name AS "fullName", p.photo_path AS "photoPath",
       CASE WHEN p.user_id IS NULL THEN nullif(u.name, '') END AS "suggestedName",
       u.platform_role AS "platformRole",
       EXISTS (SELECT 1 FROM auth_accounts a WHERE a.user_id = u.id AND a.provider_id = 'credential' AND a.password IS NOT NULL) AS "hasPassword"
     FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE u.id = $1`, [id]);
  const { platformRole, photoPath, ...me } = rows[0];
  return { ...me, photoUrl: photoPath ? deps.storage.url(photoPath) : null, admin: !!platformRole, adminCan: adminAbilities(platformRole) } as { id: string; phone: string | null; email: string | null; fullName: string | null; suggestedName: string | null; photoUrl: string | null; admin: boolean; adminCan: string[]; hasPassword: boolean };
}

async function saveProfile(deps: Deps, db: Db, id: string, fullName: string) {
  await db.query(
    `INSERT INTO customer_profiles (user_id, full_name, privacy_accepted_at, privacy_version) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name`, [id, fullName, deps.now(), PRIVACY_VERSION]);
  await db.query('UPDATE users SET name = $2, updated_at = $3 WHERE id = $1', [id, fullName, deps.now()]);
}

/** Runs a Better Auth call and turns its refusals into our own error. Anything unexpected is passed on. */
async function ask<T>(work: Promise<T>, refusal: () => ApiError): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof APIError && error.statusCode < 500) throw refusal();
    throw error;
  }
}

async function limitCodes(deps: Deps, req: Request, target: string) {
  await rateLimit(deps, `otp-ip:${req.ip}`, 200, 900);
  await rateLimit(deps, `otp-gap:${target}`, 1, RESEND_SECONDS);
  await rateLimit(deps, `otp:${target}`, 5, 900);
}
const limitTries = (deps: Deps, req: Request) => rateLimit(deps, `verify-ip:${req.ip}`, 400, 900);

/** For changes that need more than an open screen: a new SMS code to the signed-in person's own number. */
export async function sendFreshCode(deps: Deps, auth: Auth, req: Request) {
  const phone = userOf(req).phone!;
  await limitCodes(deps, req, phone);
  await auth.api.sendPhoneNumberOTP({ body: { phoneNumber: phone } }).catch(() => { throw new ApiError(502, 'SMS_FAILED', "We couldn't send the code. Please try again."); });
  return { phone, resendAfterSeconds: RESEND_SECONDS };
}
export async function useFreshCode(deps: Deps, auth: Auth, req: Request) {
  const { code } = z.object({ code: codeSchema }).parse({ code: req.body?.code });
  await limitTries(deps, req);
  await ask(auth.api.consumePhoneNumberOTP({ body: { phoneNumber: userOf(req).phone!, code } }), wrongCode);
}

export function authRoutes(deps: Deps, auth: Auth) {
  const r = Router();
  const user = requireUser(deps);

  /** Better Auth made the session; the phone gets short-lived access and single-use refresh tokens for it. */
  async function finish(sessionToken: string) {
    return inTransaction(deps.pool, async (db) => {
      const { rows } = await db.query(
        'SELECT s.id, s.user_id AS "userId", u.status FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1', [sessionToken]);
      const s = rows[0];
      if (!s) throw signedOut();
      if (s.status !== 'active') return s.id as string;
      return { ...(await issueTokens(deps, db, s.userId, s.id)), user: await getMe(deps, db, s.userId) };
    }).then(async (out) => {
      if (typeof out !== 'string') return out;
      await deps.pool.query('DELETE FROM auth_sessions WHERE id = $1', [out]);
      throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
    });
  }
  // Browsers keep the refresh token in a cookie that page scripts cannot read. The extra header, which other
  // websites cannot send, together with SameSite stops them from using it. Phones get the token in the reply.
  const cookie: CookieOptions = { httpOnly: true, sameSite: 'strict', secure: !!deps.secureCookies, path: '/v1/auth', maxAge: SESSION_DAYS * 86_400_000 };
  const isWeb = (req: Request) => req.headers['x-washout-client'] === 'web';
  const reply = (req: Request, res: Response, out: { refreshToken: string }) => {
    if (!isWeb(req)) return void res.json(out);
    const { refreshToken, ...rest } = out;
    res.cookie(COOKIE, refreshToken, cookie).json(rest);
  };
  const refreshOf = (req: Request) => {
    if (!isWeb(req)) return z.object({ refreshToken: z.string().max(200) }).parse(req.body).refreshToken;
    const found = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{20,200})`).exec(req.headers.cookie ?? '')?.[1];
    if (!found) throw signedOut();
    return found;
  };
  const bearerOf = (token: string) => new Headers({ authorization: `Bearer ${token}` });
  const sessionHeaders = async (req: Request) =>
    bearerOf((await deps.pool.query('SELECT token FROM auth_sessions WHERE id = $1', [userOf(req).sessionId])).rows[0].token);

  // Many mobile customers share one address, so address limits only stop bulk abuse. The phone and email limits are the strict ones.
  /** Email is sent after replying, so neither the answer nor its speed shows whether an account exists. */
  const later = (work: Promise<unknown>) => {
    const done = work.catch((e) => { if (!deps.quiet) console.error('after reply', e instanceof Error ? e.message : e); });
    deps.background?.(done);
  };
  const emailInUse = async (email: string) => !!(await deps.pool.query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount;

  // Phone
  r.post('/auth/otp/request', async (req, res) => {
    const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
    await limitCodes(deps, req, phone);
    try {
      await auth.api.sendPhoneNumberOTP({ body: { phoneNumber: phone } });
    } catch {
      throw new ApiError(502, 'SMS_FAILED', "We couldn't send the code. Please try again.");
    }
    res.json({ phone, resendAfterSeconds: RESEND_SECONDS });
  });

  r.post('/auth/otp/verify', async (req, res) => {
    const { phone, code } = z.object({ phone: phoneSchema, code: codeSchema }).parse(req.body);
    await limitTries(deps, req);
    const out = await ask(auth.api.verifyPhoneNumber({ body: { phoneNumber: phone, code } }), wrongCode);
    reply(req, res, await finish(out.token!));
  });

  // Email
  r.post('/auth/email/sign-up', async (req, res) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    await limitCodes(deps, req, email);
    later((async () => {
      if (await emailInUse(email)) {
        await sendMail(deps, email, alreadyJoinedMail);
      } else await auth.api.sendVerificationOTP({ body: { email, type: 'sign-in' } });
    })());
    res.json({ email, resendAfterSeconds: RESEND_SECONDS });
  });

  r.post('/auth/email/sign-up/verify', async (req, res) => {
    const b = z.object({
      email: emailSchema, code: codeSchema, fullName: nameSchema, password: passwordSchema,
      acceptPrivacy: z.literal(true, 'Please accept the privacy notice to continue.'),
    }).parse(req.body);
    await limitTries(deps, req);
    const out = await ask(auth.api.signInEmailOTP({ body: { email: b.email, otp: b.code, name: b.fullName } }), wrongCode);
    const known = (await deps.pool.query('SELECT 1 FROM customer_profiles WHERE user_id = $1', [out.user.id])).rowCount;
    if (!known) {
      // Fails only if the account already has a password, which must not be replaced here.
      await auth.api.setPassword({ body: { newPassword: b.password }, headers: bearerOf(out.token) }).catch((e) => { if (!(e instanceof APIError)) throw e; });
      await saveProfile(deps, deps.pool, out.user.id, b.fullName);
    }
    reply(req, res, await finish(out.token));
  });

  r.post('/auth/email/sign-in', async (req, res) => {
    const { email, password } = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX) }).parse(req.body);
    await limitTries(deps, req);
    await rateLimit(deps, `password:${email}`, 10, 900);
    const out = await ask(auth.api.signInEmail({ body: { email, password } }),
      () => new ApiError(400, 'WRONG_PASSWORD', 'Email or password is wrong.'));
    reply(req, res, await finish(out.token));
  });

  /** Google sign-in and sign-up. The app sends the token Google gave it; Better Auth checks it with Google's keys. */
  r.post('/auth/google', async (req, res) => {
    const { idToken } = z.object({ idToken: z.string().max(5000) }).parse(req.body);
    await limitTries(deps, req);
    if (!deps.google) throw new ApiError(503, 'GOOGLE_OFF', 'Google sign-in is not available. Use your phone number or email.');
    const failed = () => new ApiError(400, 'GOOGLE_FAILED', "Google sign-in didn't work. Please try again.");
    let verified: unknown;
    try { verified = decodeJwt(idToken).email_verified; } catch { throw failed(); }
    // Read before the token is checked, so it can only refuse. An unproven email must not claim an account.
    if (verified !== true) throw failed();
    const out = await ask(auth.api.signInSocial({ body: { provider: 'google', idToken: { token: idToken } } }), failed);
    if (!('token' in out) || !out.token) throw failed();
    reply(req, res, await finish(out.token));
  });

  // Account recovery: a code to a verified email either signs in (lost phone number) or sets a new password.
  r.post('/auth/recovery/request', async (req, res) => {
    const { email, purpose } = z.object({ email: emailSchema, purpose: z.enum(['password', 'sign-in']) }).parse(req.body);
    await limitCodes(deps, req, email);
    later((async () => {
      if (!(await emailInUse(email))) return;
      if (purpose === 'password') await auth.api.requestPasswordResetEmailOTP({ body: { email } });
      else await auth.api.sendVerificationOTP({ body: { email, type: 'sign-in' } });
    })());
    res.json({ email, resendAfterSeconds: RESEND_SECONDS });
  });

  r.post('/auth/recovery/sign-in', async (req, res) => {
    const { email, code } = z.object({ email: emailSchema, code: codeSchema }).parse(req.body);
    await limitTries(deps, req);
    // Codes sent for a new account are for that form only.
    if (!(await emailInUse(email))) throw wrongCode();
    const out = await ask(auth.api.signInEmailOTP({ body: { email, otp: code } }), wrongCode);
    reply(req, res, await finish(out.token));
  });

  r.post('/auth/recovery/password', async (req, res) => {
    const { email, code, password } = z.object({ email: emailSchema, code: codeSchema, password: passwordSchema }).parse(req.body);
    await limitTries(deps, req);
    await ask(auth.api.resetPasswordEmailOTP({ body: { email, otp: code, password } }), wrongCode);
    const out = await auth.api.signInEmail({ body: { email, password } });
    reply(req, res, await finish(out.token));
  });

  // Session
  r.post('/auth/refresh', async (req, res) => {
    const refreshToken = refreshOf(req);
    const out = await inTransaction(deps.pool, async (db) => {
      const { rows } = await db.query(
        `SELECT t.*, u.status FROM refresh_tokens t JOIN users u ON u.id = t.user_id WHERE token_hash = $1 FOR UPDATE OF t`,
        [keyedHash(deps, refreshToken)]);
      const t = rows[0];
      if (!t || t.status !== 'active' || t.expires_at <= deps.now()) return null;
      if (t.used_at) {
        // A used token came back: treat it as stolen and end the whole session.
        await db.query('DELETE FROM auth_sessions WHERE id = $1', [t.session_id]);
        return null;
      }
      await db.query('UPDATE refresh_tokens SET used_at = $2 WHERE id = $1', [t.id, deps.now()]);
      return issueTokens(deps, db, t.user_id, t.session_id);
    });
    if (!out) { res.clearCookie(COOKIE, cookie); throw signedOut(); }
    reply(req, res, out);
  });

  r.post('/auth/logout', async (req, res) => {
    const refreshToken = refreshOf(req);
    await deps.pool.query('DELETE FROM auth_sessions WHERE id = (SELECT session_id FROM refresh_tokens WHERE token_hash = $1)', [keyedHash(deps, refreshToken)]);
    res.clearCookie(COOKIE, cookie).status(204).end();
  });

  // Account details
  r.get('/me', user, async (req, res) => { res.json(await getMe(deps, deps.pool, userOf(req).id)); });

  r.put('/me', user, async (req, res) => {
    const { fullName, acceptPrivacy } = z.object({ fullName: nameSchema, acceptPrivacy: z.boolean().optional() }).parse(req.body);
    const id = userOf(req).id;
    const known = (await deps.pool.query('SELECT 1 FROM customer_profiles WHERE user_id = $1', [id])).rowCount;
    if (!known && !acceptPrivacy) throw new ApiError(400, 'PRIVACY_REQUIRED', 'Please accept the privacy notice to continue.');
    await saveProfile(deps, deps.pool, id, fullName);
    res.json(await getMe(deps, deps.pool, id));
  });

  /** Adds or changes the phone number, after a code sent by /auth/otp/request. */
  const setPhoto = async (id: string, key: string | null) => {
    const old = await deps.pool.query('UPDATE customer_profiles n SET photo_path = $2 FROM (SELECT user_id, photo_path FROM customer_profiles WHERE user_id = $1 FOR UPDATE) o WHERE n.user_id = o.user_id RETURNING o.photo_path', [id, key]);
    if (!old.rowCount) { await dropPictures(deps, [key]); throw new ApiError(409, 'NAME_REQUIRED', 'Add your name first.'); }
    await dropPictures(deps, [old.rows[0].photo_path]);
  };
  r.put('/me/photo', user, pictureBody('2mb'), async (req, res) => {
    const { id } = userOf(req), picture = pictureOf(req);
    await rateLimit(deps, `my-photo:${id}`, 20, 3600);
    await setPhoto(id, await savePicture(deps, `people/${id}`, picture));
    res.json(await getMe(deps, deps.pool, id));
  });
  r.delete('/me/photo', user, async (req, res) => {
    await setPhoto(userOf(req).id, null);
    res.json(await getMe(deps, deps.pool, userOf(req).id));
  });
  r.put('/me/phone', user, async (req, res) => {
    const { phone, code } = z.object({ phone: phoneSchema, code: codeSchema }).parse(req.body);
    await limitTries(deps, req);
    const me = userOf(req), headers = await sessionHeaders(req);
    if (me.phone === phone) throw new ApiError(400, 'SAME_PHONE', 'This is already your number.');
    const other = (await deps.pool.query(
      'SELECT u.id, u.email_verified AS "hasEmail", u.status FROM users u WHERE phone = $1', [phone])).rows[0];
    if (!other) {
      await ask(auth.api.verifyPhoneNumber({ body: { phoneNumber: phone, code, updatePhoneNumber: true }, headers }), wrongCode);
      if (me.phone) later(deps.sms(me.phone, 'Your WashOut phone number was changed. If this was not you, contact support.'));
      return void res.json(await getMe(deps, deps.pool, me.id));
    }
    await ask(auth.api.consumePhoneNumberOTP({ body: { phoneNumber: phone, code } }), wrongCode);
    if (me.phone || other.hasEmail || other.status !== 'active') {
      throw new ApiError(409, 'PHONE_TAKEN', 'This number belongs to another account. Sign in with that number instead.');
    }
    // A new email sign-up by someone who already books with this phone. They proved both, so the email joins the older account.
    const out = await inTransaction(deps.pool, async (db) => {
      const mine = (await db.query('SELECT email FROM users WHERE id = $1 AND phone IS NULL FOR UPDATE', [me.id])).rows[0];
      if (!mine) throw signedOut();
      await db.query('UPDATE refresh_tokens SET user_id = $2 WHERE user_id = $1', [me.id, other.id]);
      await db.query('UPDATE auth_sessions SET user_id = $2 WHERE user_id = $1', [me.id, other.id]);
      await db.query(`UPDATE auth_accounts SET user_id = $2, account_id = CASE WHEN provider_id = 'credential' THEN $3 ELSE account_id END WHERE user_id = $1`, [me.id, other.id, other.id]);
      await db.query('DELETE FROM customer_profiles WHERE user_id = $1', [me.id]);
      await db.query('DELETE FROM users WHERE id = $1', [me.id]);
      await db.query('UPDATE users SET email = $2, email_verified = true, updated_at = $3 WHERE id = $1 AND NOT email_verified', [other.id, mine.email, deps.now()]);
      return { ...(await issueTokens(deps, db, other.id, me.sessionId)), user: await getMe(deps, db, other.id) };
    });
    if (isWeb(req)) res.cookie(COOKIE, out.refreshToken, cookie);
    res.json({ ...out.user, tokens: { accessToken: out.accessToken, ...(!isWeb(req) && { refreshToken: out.refreshToken }) } });
  });

  r.post('/me/email/request', user, async (req, res) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    await limitCodes(deps, req, email);
    if ((await getMe(deps, deps.pool, userOf(req).id)).email === email) throw new ApiError(400, 'SAME_EMAIL', 'This is already your email.');
    const headers = await sessionHeaders(req);
    later(auth.api.requestEmailChangeEmailOTP({ body: { newEmail: email }, headers }));
    res.json({ email, resendAfterSeconds: RESEND_SECONDS });
  });

  r.put('/me/email', user, async (req, res) => {
    const { email, code } = z.object({ email: emailSchema, code: codeSchema }).parse(req.body);
    await limitTries(deps, req);
    const before = await getMe(deps, deps.pool, userOf(req).id);
    await ask(auth.api.changeEmailEmailOTP({ body: { newEmail: email, otp: code }, headers: await sessionHeaders(req) }), wrongCode);
    if (before.email) later(sendMail(deps, before.email, emailChangedMail));
    res.json(await getMe(deps, deps.pool, before.id));
  });

  const endOthers = async (req: Request) =>
    (await deps.pool.query('DELETE FROM auth_sessions WHERE user_id = $1 AND id <> $2', [userOf(req).id, userOf(req).sessionId])).rowCount ?? 0;
  /** Sets the first password, or changes it when the current one is known. Everyone else signed in is signed out. */
  r.put('/me/password', user, async (req, res) => {
    const b = z.object({ current: z.string().max(PASSWORD_MAX).optional(), password: passwordSchema }).parse(req.body);
    const me = await getMe(deps, deps.pool, userOf(req).id), headers = await sessionHeaders(req);
    if (!me.email) throw new ApiError(409, 'EMAIL_REQUIRED', 'Add your email first. You sign in with your email and password together.');
    await rateLimit(deps, `password-change:${me.id}`, 10, 900);
    const wrong = () => new ApiError(400, 'WRONG_PASSWORD', 'Your current password is wrong.', { current: 'Your current password is wrong.' });
    if (me.hasPassword) {
      if (!b.current) throw wrong();
      await ask(auth.api.changePassword({ body: { currentPassword: b.current, newPassword: b.password }, headers }), wrong);
    } else await ask(auth.api.setPassword({ body: { newPassword: b.password }, headers }), wrong);
    await endOthers(req);
    later(sendMail(deps, me.email, passwordChangedMail));
    res.json(await getMe(deps, deps.pool, me.id));
  });
  r.post('/me/sign-out-others', user, async (req, res) => { res.json({ ended: await endOthers(req) }); });

  // Deleting needs a fresh code, so someone who only finds an open screen cannot do it.
  r.post('/me/delete/request', user, requirePhone, async (req, res) => {
    await refuseIfBusy(deps.pool, userOf(req).id, deps.now());
    res.json(await sendFreshCode(deps, auth, req));
  });
  r.post('/me/delete', user, requirePhone, async (req, res) => {
    const me = await getMe(deps, deps.pool, userOf(req).id);
    await refuseIfBusy(deps.pool, me.id, deps.now());
    await useFreshCode(deps, auth, req);
    const pictures = await inTransaction(deps.pool, (db) => deleteAccount(db, me.id, deps.now()));
    later(dropPictures(deps, pictures));
    later(me.email ? sendMail(deps, me.email, accountDeletedMail) : deps.sms(me.phone!, 'Your WashOut account was deleted. If this was not you, contact support.'));
    res.clearCookie(COOKIE, cookie).status(204).end();
  });
  return r;
}
