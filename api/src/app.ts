import { randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { toNodeHandler } from 'better-auth/node';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { createAuth } from './lib/betterAuth.ts';
import type { Deps } from './lib/context.ts';
import { ApiError } from './lib/errors.ts';
import { count, recordError } from './lib/health.ts';
import { SUPPORT_EMAIL } from './lib/emailTemplate.ts';
import { settings, supportPhone } from './lib/settings.ts';
import { localMedia, localStorage } from './lib/storage.ts';
import { authRoutes } from './modules/auth.ts';
import { bookingRoutes } from './modules/bookings.ts';
import { adminRoutes } from './modules/admin.ts';
import { adminOpsRoutes } from './modules/adminOps.ts';
import { adminInsightRoutes } from './modules/adminInsight.ts';
import { adminSystemRoutes } from './modules/adminSystem.ts';
import { businessRoutes } from './modules/business.ts';
import { businessBookingRoutes } from './modules/businessBookings.ts';
import { paymentRoutes } from './modules/payments.ts';
import { payoutRoutes } from './modules/payouts.ts';
import { notificationRoutes } from './modules/notifications.ts';
import { placeRoutes } from './modules/places.ts';
import { providerRoutes } from './modules/providers.ts';
import { reviewRoutes } from './modules/reviews.ts';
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
  // For the bars on the system status page. A server error counts as a failure; a refused request does not.
  app.use('/v1', (_req, res, next) => {
    const at = performance.now();
    res.on('finish', () => count(deps.pool, 'api', res.statusCode < 500 || res.locals.closed === true, performance.now() - at, deps.background));
    next();
  });
  app.use(express.json({ limit: '100kb', verify: (req, _res, buf) => { if (req.url === '/v1/payments/webhook') (req as unknown as { rawBody: Buffer }).rawBody = buf; } }));
  if (deps.localPhotos || deps.storage === localStorage) app.use('/media', express.static(localMedia, { maxAge: '1d', index: false }));
  app.get('/health', async (_req, res) => {
    await deps.pool.query('SELECT 1');
    res.json({ ok: true });
  });
  app.get('/v1/support', async (_req, res) => { res.json({ phone: await supportPhone(deps), email: SUPPORT_EMAIL }); });
  // Signing in, account details and the admin pages keep working, so WashOut can turn this off again.
  app.use('/v1', async (req, res, next) => {
    if (/^\/(auth|me|admin)(\/|$)|^\/business\/me$|^\/payments\/webhook$/.test(req.path)) return next();
    const s = await settings(deps);
    res.locals.closed = s.maintenance;
    if (s.maintenance) throw new ApiError(503, 'MAINTENANCE', s.maintenanceMessage || 'WashOut is being updated. Please try again soon.');
    next();
  });
  app.use('/v1', paymentRoutes(deps), authRoutes(deps, auth), vehicleRoutes(deps), providerRoutes(deps), bookingRoutes(deps), reviewRoutes(deps), notificationRoutes(deps),
    businessBookingRoutes(deps), businessRoutes(deps), payoutRoutes(deps, auth), placeRoutes(deps), adminRoutes(deps), adminOpsRoutes(deps), adminInsightRoutes(deps), adminSystemRoutes(deps));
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
      const what = `${req.method} ${req.path.replace(/[\da-f]{8}-[\da-f-]{27}/gi, ':id')} (${err?.code ?? err?.name ?? 'error'}, ${id})`;
      const saved = recordError(deps.pool, 'api', what).catch(() => {});
      deps.background?.(saved);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.', id } });
    }
  };
  app.use(onError);
  return app;
}
