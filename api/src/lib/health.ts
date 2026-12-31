import type { Pool } from 'pg';

export type Service = 'api' | 'sms' | 'email' | 'photos' | 'payments';
const KEEP_DAYS = 30;

/** Phone numbers and emails are taken out, in case a provider repeats one in its error. */
export async function recordError(pool: Pool, service: Service, message: string) {
  const text = message.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/\+?\b\d{9,15}\b/g, '[number]').slice(0, 300);
  await pool.query(
    `INSERT INTO service_health (service, last_error_at, last_error) VALUES ($1, now(), $2) ON CONFLICT (service) DO UPDATE SET last_error_at = now(), last_error = $2`, [service, text]);
  await pool.query('INSERT INTO system_errors (service, message) VALUES ($1,$2)', [service, text]);
  if (Math.random() < 0.05) await pool.query('DELETE FROM system_errors WHERE created_at < now() - make_interval(days => $1)', [KEEP_DAYS]);
}
type Counted = Service | 'database';
interface Tally { service: Counted; hour: string; ok: number; failed: number; ms: number }
const BATCH_MS = 5000, KEEP_STATS_DAYS = 100;
const waiting = new WeakMap<Pool, { tallies: Map<string, Tally>; saving: boolean }>();
const queue = (pool: Pool) => { let q = waiting.get(pool); if (!q) waiting.set(pool, q = { tallies: new Map(), saving: false }); return q; };
function add(pool: Pool, service: Counted, worked: boolean, ms: number) {
  const hour = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString(), { tallies } = queue(pool), key = service + hour;
  const t = tallies.get(key) ?? { service, hour, ok: 0, failed: 0, ms: 0 };
  t[worked ? 'ok' : 'failed']++; t.ms += Math.round(ms); tallies.set(key, t);
}
/** Writes the counts so far. How long that takes is the database's own speed, saved with the next batch. */
export async function saveCounts(pool: Pool) {
  const q = queue(pool), rows = [...q.tallies.values()];
  if (!rows.length) return;
  q.tallies.clear();
  const at = performance.now();
  try { await pool.query(
    `INSERT INTO service_stats (service, hour, ok, failed, total_ms) SELECT * FROM unnest($1::text[], $2::timestamptz[], $3::int[], $4::int[], $5::bigint[])
     ON CONFLICT (service, hour) DO UPDATE SET ok = service_stats.ok + excluded.ok, failed = service_stats.failed + excluded.failed, total_ms = service_stats.total_ms + excluded.total_ms`,
    [rows.map((r) => r.service), rows.map((r) => r.hour), rows.map((r) => r.ok), rows.map((r) => r.failed), rows.map((r) => r.ms)]); } catch (e) {
    // Kept for the next try, together with the database's own failure.
    for (const r of rows) { const k = r.service + r.hour, t = q.tallies.get(k); q.tallies.set(k, t ? { ...t, ok: t.ok + r.ok, failed: t.failed + r.failed, ms: t.ms + r.ms } : r); }
    add(pool, 'database', false, performance.now() - at);
    throw e;
  }
  add(pool, 'database', true, performance.now() - at);
  if (Math.random() < 0.01) await pool.query('DELETE FROM service_stats WHERE hour < now() - make_interval(days => $1)', [KEEP_STATS_DAYS]);
}
/** Counts one call for the status charts. Calls within a few seconds are saved together, so this adds almost no work. */
export function count(pool: Pool, service: Service, worked: boolean, ms: number, background?: (work: Promise<unknown>) => void) {
  add(pool, service, worked, ms);
  const q = queue(pool);
  if (q.saving) return;
  q.saving = true;
  const work = new Promise((r) => { setTimeout(r, BATCH_MS).unref(); }).then(() => { q.saving = false; return saveCounts(pool); }).catch(() => {});
  background?.(work);
}

/** Notes whether each call worked. A problem with the note itself never affects the call. */
export const watched = <A extends unknown[]>(pool: Pool, service: Service, call: (...a: A) => Promise<void>, background?: (work: Promise<unknown>) => void) => async (...a: A): Promise<void> => {
  const at = performance.now(), done = (worked: boolean) => count(pool, service, worked, performance.now() - at, background);
  const lost = (e: unknown) => console.error('health not saved', e instanceof Error ? e.message : e);
  try { await call(...a); done(true); } catch (e) {
    done(false);
    await recordError(pool, service, e instanceof Error ? e.message : 'Unknown error').catch(lost);
    throw e;
  }
  await pool.query(`INSERT INTO service_health (service, last_ok_at) VALUES ($1, now()) ON CONFLICT (service) DO UPDATE SET last_ok_at = now()`, [service]).catch(lost);
};
