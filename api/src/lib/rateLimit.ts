import { ApiError } from './errors.ts';
import type { Deps } from './context.ts';

/** One statement, so parallel tries are all counted. Uses the database's clock, which every copy of the API shares. */
export async function rateLimit(deps: Pick<Deps, 'pool'>, key: string, max: number, windowSeconds: number) {
  const { rows } = await deps.pool.query(
    `INSERT INTO rate_limits AS r (key, count, resets_at) VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN r.resets_at <= now() THEN 1 ELSE r.count + 1 END,
       resets_at = CASE WHEN r.resets_at <= now() THEN EXCLUDED.resets_at ELSE r.resets_at END
     RETURNING count, ceil(extract(epoch FROM resets_at - now()))::int AS wait`, [key, windowSeconds]);
  // Finished windows are cleared now and then, so numbers and emails are not kept.
  if (Math.random() < 0.02) await deps.pool.query('DELETE FROM rate_limits WHERE resets_at <= now()');
  if (rows[0].count > max) {
    throw new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many tries. Please wait and try again.', { retryAfterSeconds: Math.max(1, rows[0].wait) });
  }
}
