import { ApiError } from './errors.ts';
import type { Deps } from './context.ts';

export async function rateLimit(deps: Deps, key: string, max: number, windowSeconds: number) {
  const k = `${deps.prefix}:rl:${key}`;
  const res = await deps.redis.multi().incr(k).expire(k, windowSeconds, 'NX').ttl(k).exec();
  const count = Number(res?.[0]?.[1] ?? 0);
  if (count > max) {
    const wait = Math.max(1, Number(res?.[2]?.[1] ?? windowSeconds));
    throw new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many tries. Please wait and try again.', { retryAfterSeconds: wait });
  }
}
