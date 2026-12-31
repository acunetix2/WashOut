import { z } from 'zod';
import { consoleEmail, resendEmail } from './lib/email.ts';
import { consoleSms, logFailures, mobileSasaBalance, mobileSasaSms } from './lib/sms.ts';
import { paystack } from './lib/paystack.ts';
import { localStorage, r2Storage, type R2Options } from './lib/storage.ts';

const env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default('postgres://washout:washout_local@127.0.0.1:5442/washout'),
  AUTH_SECRET: z.string().min(32),
  SMS_PROVIDER: z.enum(['console', 'mobilesasa']).default('console'),
  MOBILESASA_API_TOKEN: z.string().optional(),
  MOBILESASA_SENDER_ID: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  PUBLIC_URL: z.url().default('http://localhost:4000'),
  BETTER_AUTH_API_KEY: z.string().optional(),
  GOOGLE_CLIENT_IDS: z.string().default('').transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean)),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  PROXY_SECRET: z.string().min(32).optional().or(z.literal("")),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_URL: z.string().optional(),
  PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_/, 'PAYSTACK_SECRET_KEY starts with sk_test_ or sk_live_').optional().or(z.literal('')),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional(),
  SUPPORT_PHONE: z.string().optional(),
}).parse(process.env);

if (env.NODE_ENV === 'production' && (env.SMS_PROVIDER === 'console' || env.EMAIL_PROVIDER === 'console')) {
  throw new Error('SMS_PROVIDER and EMAIL_PROVIDER "console" print sign-in codes and are not allowed in production');
}
function smsSender() {
  if (env.SMS_PROVIDER === 'console') return consoleSms;
  if (!env.MOBILESASA_API_TOKEN || !env.MOBILESASA_SENDER_ID) throw new Error('SMS_PROVIDER "mobilesasa" needs MOBILESASA_API_TOKEN and MOBILESASA_SENDER_ID');
  return logFailures(mobileSasaSms({ token: env.MOBILESASA_API_TOKEN, senderId: env.MOBILESASA_SENDER_ID }));
}
function emailSender() {
  if (env.EMAIL_PROVIDER === 'console') return consoleEmail;
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new Error('EMAIL_PROVIDER "resend" needs RESEND_API_KEY and EMAIL_FROM');
  return resendEmail({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM });
}
const r2 = { accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET, publicUrl: env.R2_PUBLIC_URL };
const r2Set = Object.values(r2).filter(Boolean).length;
if (r2Set && r2Set < 5) throw new Error('Set all five R2_ values, or none');

export const config = env;
export const sms = smsSender();
export const email = emailSender();
export const payments = env.PAYSTACK_SECRET_KEY ? paystack({ secretKey: env.PAYSTACK_SECRET_KEY, webhookSecret: env.PAYSTACK_WEBHOOK_SECRET || undefined }) : undefined;
export const smsBalance = env.SMS_PROVIDER === 'mobilesasa' ? mobileSasaBalance(env.MOBILESASA_API_TOKEN!) : undefined;
/** Pictures go to Cloudflare R2 when it is set up, otherwise to a folder on this computer. */
/** Loads a picture every email uses, the way a customer's phone would. */
export const checkPhotos = r2Set ? async () => {
  const res = await fetch(`${r2.publicUrl!.replace(/\/$/, '')}/brand/email-logo.png`, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Photos answered with HTTP ${res.status}`);
} : undefined;
export const storage = r2Set ? r2Storage(r2 as R2Options) : localStorage;
