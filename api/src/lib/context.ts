import type { Pool, PoolClient } from 'pg';
import { type Mail, render } from './emailTemplate.ts';
import { supportPhone } from './settings.ts';
import type { PaymentGateway } from './paystack.ts';
import type { Storage } from './storage.ts';

export type SmsSender = (phone: string, text: string) => Promise<void>;
export type EmailSender = (to: string, subject: string, text: string, html?: string) => Promise<void>;
export interface Deps {
  pool: Pool;
  sms: SmsSender;
  email: EmailSender;
  storage: Storage;
  /** Pictures are in a folder on this computer, so the API serves them itself. */
  localPhotos?: boolean;
  /** Google client IDs whose sign-ins are accepted. Off when missing. Tests replace the check. */
  google?: { clientIds: string[]; verifyIdToken?: (token: string) => Promise<boolean> };
  /** Paystack. Paying in the app is off when missing. */
  payments?: PaymentGateway;
  /** Tests: answers place searches without the internet. */
  fetchPlaces?: typeof fetch;
  now: () => Date;
  authSecret: string;
  supportPhone?: string;
  /** Address of this API, used by Better Auth. */
  publicUrl?: string;
  /** How many proxies sit in front, so limits see the real address. */
  trustProxy?: number;
  /** Shared with the business portal's Worker, which passes on the real address. */
  proxySecret?: string;
  /** Cookies for the web portals are HTTPS-only. */
  secureCookies?: boolean;
  /** Turns on the Better Auth dashboard. */
  betterAuthApiKey?: string;
  /** Keeps a serverless host running until work left after the reply is done. */
  background?: (work: Promise<unknown>) => void;
  /** For the system status page. */
  smsBalance?: () => Promise<string>;
  checkPhotos?: () => Promise<void>;
  /** Tests: no error output for expected failures. */
  quiet?: boolean;
}
/** Sends one of the emails in emailTemplate.ts. */
export async function sendMail(deps: Pick<Deps, 'email' | 'supportPhone' | 'now' | 'pool'>, to: string, mail: Mail) {
  const { subject, text, html } = render(mail, { to, supportPhone: (await supportPhone(deps)) ?? undefined, year: deps.now().getFullYear() });
  return deps.email(to, subject, text, html);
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
