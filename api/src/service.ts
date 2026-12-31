import pg from 'pg';
import { createApp } from './app.ts';
import { checkPhotos, config, email, payments, sms, smsBalance, storage } from './config.ts';
import type { Deps } from './lib/context.ts';
import { watched } from './lib/health.ts';
import { localStorage } from './lib/storage.ts';

/** The app with its real database and providers, for the local server and the Neon Function. */
export function createService(o: { connections: number; background?: Deps['background'] }) {
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: o.connections });
  const app = createApp({
    payments, pool, now: () => new Date(), authSecret: config.AUTH_SECRET, supportPhone: config.SUPPORT_PHONE,
    trustProxy: config.TRUST_PROXY, proxySecret: config.PROXY_SECRET, secureCookies: config.NODE_ENV === 'production',
    storage: { url: storage.url, put: watched(pool, 'photos', storage.put, o.background), remove: storage.remove }, localPhotos: storage === localStorage, checkPhotos, smsBalance, google: config.GOOGLE_CLIENT_IDS.length ? { clientIds: config.GOOGLE_CLIENT_IDS } : undefined,
    publicUrl: config.PUBLIC_URL, betterAuthApiKey: config.BETTER_AUTH_API_KEY || undefined,
    sms: watched(pool, 'sms', sms, o.background), email: watched(pool, 'email', email, o.background), background: o.background,
  });
  return { app, pool };
}
