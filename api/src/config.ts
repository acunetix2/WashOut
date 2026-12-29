import { z } from 'zod';
import { localStorage, r2Storage, type R2Options } from './lib/storage.ts';

const env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default('postgres://washout:washout_local@127.0.0.1:5442/washout'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6389/0'),
  AUTH_SECRET: z.string().min(32),
  SMS_PROVIDER: z.enum(['console']).default('console'),
  EMAIL_PROVIDER: z.enum(['console']).default('console'),
  PUBLIC_URL: z.url().default('http://localhost:4000'),
  BETTER_AUTH_API_KEY: z.string().optional(),
  GOOGLE_CLIENT_IDS: z.string().default('').transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean)),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_URL: z.string().optional(),
  SUPPORT_PHONE: z.string().optional(),
}).parse(process.env);

if (env.NODE_ENV === 'production' && (env.SMS_PROVIDER === 'console' || env.EMAIL_PROVIDER === 'console')) {
  throw new Error('SMS_PROVIDER and EMAIL_PROVIDER "console" print sign-in codes and are not allowed in production');
}
const r2 = { accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET, publicUrl: env.R2_PUBLIC_URL };
const r2Set = Object.values(r2).filter(Boolean).length;
if (r2Set && r2Set < 5) throw new Error('Set all five R2_ values, or none');

export const config = env;
/** Pictures go to Cloudflare R2 when it is set up, otherwise to a folder on this computer. */
export const storage = r2Set ? r2Storage(r2 as R2Options) : localStorage;
