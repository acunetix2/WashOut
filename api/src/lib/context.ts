import type { Pool, PoolClient } from 'pg';
import type { Redis } from 'ioredis';
import type { Storage } from './storage.ts';

export type SmsSender = (phone: string, text: string) => Promise<void>;
export type EmailSender = (to: string, subject: string, text: string) => Promise<void>;
export interface Deps {
  pool: Pool;
  redis: Redis;
  sms: SmsSender;
  email: EmailSender;
  storage: Storage;
  /** Google client IDs whose sign-ins are accepted. Off when missing. Tests replace the check. */
  google?: { clientIds: string[]; verifyIdToken?: (token: string) => Promise<boolean> };
  now: () => Date;
  authSecret: string;
  /** Keeps rate-limit counters of separate environments apart. */
  prefix: string;
  supportPhone?: string;
  /** Address of this API, used by Better Auth. */
  publicUrl?: string;
  /** How many proxies sit in front, so limits see the real address. */
  trustProxy?: number;
  /** Cookies for the web portals are HTTPS-only. */
  secureCookies?: boolean;
  /** Turns on the Better Auth dashboard. */
  betterAuthApiKey?: string;
  /** Tests: no error output for expected failures. */
  quiet?: boolean;
}
export type Db = Pool | PoolClient;

export async function inTransaction<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}
