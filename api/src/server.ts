import { Redis } from 'ioredis';
import pg from 'pg';
import { createApp } from './app.ts';
import { config, storage } from './config.ts';

const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 15 });
const redis = new Redis(config.REDIS_URL);
redis.on('error', (e) => console.error('redis', e.message));
pool.on('error', (e) => console.error('postgres', e.message));

const app = createApp({
  pool, redis, now: () => new Date(), authSecret: config.AUTH_SECRET, prefix: 'washout', supportPhone: config.SUPPORT_PHONE,
  trustProxy: config.TRUST_PROXY, secureCookies: config.NODE_ENV === 'production',
  storage, google: config.GOOGLE_CLIENT_IDS.length ? { clientIds: config.GOOGLE_CLIENT_IDS } : undefined,
  publicUrl: config.PUBLIC_URL, betterAuthApiKey: config.BETTER_AUTH_API_KEY || undefined,
  sms: async (phone, text) => { console.log(`[sms to ${phone}] ${text}`); },
  email: async (to, subject, text) => { console.log(`[email to ${to}] ${subject}: ${text.replaceAll('\n', ' ')}`); },
});
const server = app.listen(config.PORT, () => console.log(`WashOut API on http://localhost:${config.PORT}`));
// Longer than phones and load balancers keep idle connections, so a reused one is not cut off mid-request.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(async () => { await pool.end(); redis.disconnect(); process.exit(0); }));
}
