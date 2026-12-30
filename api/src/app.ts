import { randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { toNodeHandler } from 'better-auth/node';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { createAuth } from './lib/betterAuth.ts';
import type { Deps } from './lib/context.ts';
import { ApiError } from './lib/errors.ts';
import { localMedia, localStorage } from './lib/storage.ts';
import { authRoutes } from './modules/auth.ts';
import { bookingRoutes } from './modules/bookings.ts';
import { adminRoutes } from './modules/admin.ts';
import { businessRoutes } from './modules/business.ts';
import { businessBookingRoutes } from './modules/businessBookings.ts';
import { notificationRoutes } from './modules/notifications.ts';
import { providerRoutes } from './modules/providers.ts';
import { vehicleRoutes } from './modules/vehicles.ts';

export function createApp(deps: Deps) {
  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const auth = createAuth(deps);
  // Only the dashboard's own signed routes are public. Customers use /v1/auth, which has our limits.
  if (deps.betterAuthApiKey) app.all('/api/auth/dash{/*path}', toNodeHandler(auth));
  app.set('trust proxy', deps.trustProxy ?? false);
  const secret = deps.proxySecret ? Buffer.from(deps.proxySecret) : null;
  // The business portal's Worker sends the real address. Without its secret the header is ignored, so callers cannot fake one.
  if (secret) app.use((req, _res, next) => {
    const given = Buffer.from(String(req.headers['x-washout-proxy'] ?? '')), ip = String(req.headers['x-washout-client-ip'] ?? '');
    if (isIP(ip) && given.length === secret.length && timingSafeEqual(given, secret)) Object.defineProperty(req, 'ip', { value: ip });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  if (deps.storage === localStorage) app.use('/media', express.static(localMedia, { maxAge: '1d', index: false }));
  app.get('/health', async (_req, res) => {
    await deps.pool.query('SELECT 1');
    res.json({ ok: true });
  });
  app.get('/v1/support', (_req, res) => { res.json({ phone: deps.supportPhone || null }); });
  app.use('/v1', authRoutes(deps, auth), vehicleRoutes(deps), providerRoutes(deps), bookingRoutes(deps), notificationRoutes(deps),
    businessBookingRoutes(deps), businessRoutes(deps), adminRoutes(deps));
  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Not found.')));

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: { code: 'INVALID_INPUT', message: err.issues[0]?.message ?? 'Check your details.',
        fields: Object.fromEntries(err.issues.map((i) => [i.path.join('.'), i.message])) } });
    } else if (err instanceof ApiError) {
      const wait = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
      if (wait) res.set('Retry-After', String(wait));
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    } else if (err?.type?.startsWith?.('entity.')) {
      res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'The request could not be read.' } });
    } else {
      const id = randomUUID();
      console.error(`[${id}] ${req.method} ${req.path}`, err);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.', id } });
    }
  };
  app.use(onError);
  return app;
}
