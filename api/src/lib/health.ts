import type { Pool } from 'pg';

export type Service = 'api' | 'sms' | 'email' | 'photos';
const KEEP_DAYS = 30;

/** Phone numbers and emails are taken out, in case a provider repeats one in its error. */
export async function recordError(pool: Pool, service: Service, message: string) {
  const text = message.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/\+?\b\d{9,15}\b/g, '[number]').slice(0, 300);
  await pool.query(
    `INSERT INTO service_health (service, last_error_at, last_error) VALUES ($1, now(), $2) ON CONFLICT (service) DO UPDATE SET last_error_at = now(), last_error = $2`, [service, text]);
  await pool.query('INSERT INTO system_errors (service, message) VALUES ($1,$2)', [service, text]);
  if (Math.random() < 0.05) await pool.query('DELETE FROM system_errors WHERE created_at < now() - make_interval(days => $1)', [KEEP_DAYS]);
}
/** Notes whether each call worked. A problem with the note itself never affects the call. */
export const watched = <A extends unknown[]>(pool: Pool, service: Service, call: (...a: A) => Promise<void>) => async (...a: A): Promise<void> => {
  const lost = (e: unknown) => console.error('health not saved', e instanceof Error ? e.message : e);
  try { await call(...a); } catch (e) {
    await recordError(pool, service, e instanceof Error ? e.message : 'Unknown error').catch(lost);
    throw e;
  }
  await pool.query(`INSERT INTO service_health (service, last_ok_at) VALUES ($1, now()) ON CONFLICT (service) DO UPDATE SET last_ok_at = now()`, [service]).catch(lost);
};
