import { Router } from 'express';
import { z } from 'zod';
import { PLATFORM_ROLES, requireAdmin } from '../lib/adminAccess.ts';
import { audit } from '../lib/audit.ts';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { phoneSchema } from '../lib/phone.ts';
import { saveCounts } from '../lib/health.ts';
import { forgetSettings, settings, settingsSchema } from '../lib/settings.ts';
import { userOf } from './auth.ts';

const PAGE = 50, NAME = `coalesce(p.full_name, nullif(u.name, ''))`;
const STARTED = new Date();

export function adminSystemRoutes(deps: Deps) {
  const r = Router(), can = (a: Parameters<typeof requireAdmin>[1]) => requireAdmin(deps, a);

  // Controls
  const types = async () => (await deps.pool.query(
    `SELECT c.id, c.name, c.active, (SELECT count(*)::int FROM vehicles v WHERE v.category_id = c.id AND v.archived_at IS NULL) AS vehicles FROM vehicle_categories c ORDER BY c.sort, c.name`)).rows;
  const controls = async () => ({ settings: await settings(deps), defaultSupportPhone: deps.supportPhone || null, vehicleTypes: await types(), payments: !deps.payments ? 'off' : deps.payments.test ? 'test' : 'live' });
  r.get('/admin/controls', ...can('controls'), async (_req, res) => { forgetSettings(deps); res.json(await controls()); });
  r.put('/admin/controls', ...can('controls'), async (req, res) => {
    const change = settingsSchema.partial().strict().parse(req.body), given = Object.fromEntries(Object.entries(change).filter(([k]) => k in req.body));
    if (given.paymentsOpen && !deps.payments) throw new ApiError(409, 'NOT_CONNECTED', 'Connect Paystack first.');
    await inTransaction(deps.pool, async (db) => {
      await db.query(`INSERT INTO settings (key, value) VALUES ('platform', '{}') ON CONFLICT DO NOTHING`);
      const before = settingsSchema.parse((await db.query(`SELECT value FROM settings WHERE key = 'platform' FOR UPDATE`)).rows[0].value);
      const after = settingsSchema.parse({ ...before, ...given });
      const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => after[k] !== before[k]);
      if (!changed.length) return;
      await db.query(`UPDATE settings SET value = $1 WHERE key = 'platform'`, [after]);
      await audit(db, { actor: userOf(req).id, action: 'controls.changed', type: 'settings', id: 'platform', details: Object.fromEntries(changed.map((k) => [k, { from: before[k], to: after[k] }])) });
    });
    forgetSettings(deps);
    res.json(await controls());
  });
  const type = z.object({ name: z.string().trim().min(2, 'Enter a name.').max(40), active: z.boolean().default(true) });
  const sameName = (e: unknown) => { throw (e as { code?: string }).code === '23505' ? new ApiError(409, 'TYPE_EXISTS', 'There is already a vehicle type with that name.') : e; };
  r.post('/admin/vehicle-types', ...can('controls'), async (req, res) => {
    const t = type.parse(req.body);
    await inTransaction(deps.pool, async (db) => {
      const { id } = (await db.query('INSERT INTO vehicle_categories (name, active, sort) SELECT $1, $2, coalesce(max(sort), 0) + 1 FROM vehicle_categories RETURNING id', [t.name, t.active]).catch(sameName)).rows[0];
      await audit(db, { actor: userOf(req).id, action: 'vehicle_type.added', type: 'vehicle_type', id, details: t });
    });
    res.status(201).json(await controls());
  });
  r.put('/admin/vehicle-types/:id', ...can('controls'), async (req, res) => {
    const t = type.parse(req.body), id = z.uuid().parse(req.params.id);
    await inTransaction(deps.pool, async (db) => {
      const before = (await db.query('SELECT name, active FROM vehicle_categories WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!before) throw notFound('Vehicle type');
      await db.query('UPDATE vehicle_categories SET name = $2, active = $3 WHERE id = $1', [id, t.name, t.active]).catch(sameName);
      await audit(db, { actor: userOf(req).id, action: 'vehicle_type.changed', type: 'vehicle_type', id, details: { from: before, to: t } });
    });
    res.json(await controls());
  });

  // System status
  r.get('/admin/status', ...can('status'), async (req, res) => {
    const { range } = z.object({ range: z.enum(['day', 'quarter']).default('day') }).parse(req.query), step = range === 'day' ? 'hour' : 'day';
    await saveCounts(deps.pool);
    const timed = async <T>(work: () => Promise<T>) => { const at = performance.now(); const value = await work(); return { value, ms: Math.round(performance.now() - at) }; };
    const failed = (e: unknown) => ({ failed: e instanceof Error ? e.message : 'Unknown error' });
    const [db, info, health, errors, photo, balance, stats] = await Promise.all([
      timed(() => deps.pool.query('SELECT 1')),
      deps.pool.query(`SELECT pg_database_size(current_database())::float8 AS size, (SELECT max(name) FROM schema_migrations) AS version`),
      deps.pool.query(`SELECT h.service, h.last_ok_at AS "lastOkAt", h.last_error_at AS "lastErrorAt", h.last_error AS "lastError",
        (SELECT count(*)::int FROM system_errors e WHERE e.service = h.service AND e.created_at > now() - interval '24 hours') AS errors FROM service_health h`),
      deps.pool.query('SELECT id, service, message, created_at AS at FROM system_errors ORDER BY id DESC LIMIT 30'),
      deps.checkPhotos ? timed(deps.checkPhotos).catch(failed) : null,
      deps.smsBalance ? deps.smsBalance().then((value) => ({ value }), failed) : null,
      // Whole hours, or whole days in Nairobi.
      deps.pool.query(`SELECT s.service, t.at AT TIME ZONE 'Africa/Nairobi' AS at, coalesce(sum(x.ok), 0)::int AS ok, coalesce(sum(x.failed), 0)::int AS failed, round(sum(x.total_ms) / nullif(sum(x.ok + x.failed), 0))::int AS ms
        FROM unnest(ARRAY['api','database','sms','email','photos','payments']) s(service)
        CROSS JOIN generate_series(date_trunc($1, now() AT TIME ZONE 'Africa/Nairobi') - $2::interval, date_trunc($1, now() AT TIME ZONE 'Africa/Nairobi'), ('1 ' || $1)::interval) t(at)
        LEFT JOIN service_stats x ON x.service = s.service AND date_trunc($1, x.hour AT TIME ZONE 'Africa/Nairobi') = t.at GROUP BY s.service, t.at ORDER BY t.at`, [step, range === 'day' ? '23 hours' : '89 days']),
    ]);
    const seen = Object.fromEntries(health.rows.map((h) => [h.service, h]));
    /** A service is in trouble when its latest call failed. With no calls yet, nothing is claimed. */
    const state = (s: string) => { const h = seen[s]; return !h ? 'unknown' : h.lastErrorAt && (!h.lastOkAt || h.lastErrorAt > h.lastOkAt) ? 'problem' : 'ok'; };
    const row = (id: string, over: object = {}) => ({ id, state: state(id), lastOkAt: null, lastErrorAt: null, lastError: null, errors: 0, ...seen[id], detail: null, ...over });
    const wrong = photo && 'failed' in photo;
    res.json({
      checkedAt: new Date(), startedAt: STARTED,
      services: [
        // This answer proves the API works, so only recent failures count against it.
        row('api', { state: seen.api?.errors ? 'problem' : 'ok' }),
        row('database', { state: db.ms > 1000 ? 'problem' : 'ok', detail: `Answers in ${db.ms} ms · version ${info.rows[0].version.slice(0, 3)}` }),
        row('sms', { detail: balance ? ('failed' in balance ? "Couldn't read the SMS balance" : `SMS balance: ${balance.value}`) : null }),
        row('email'),
        row('photos', photo ? { state: wrong ? 'problem' : 'ok', detail: wrong ? photo.failed : `Answers in ${photo.ms} ms` } : {}),
        row('payments', deps.payments ? { detail: deps.payments.test ? 'Paystack test mode. No money moves.' : 'Paystack live' } : { state: 'off' }),
      ],
      errors: errors.rows, range, databaseMb: Math.round(info.rows[0].size / 104857.6) / 10,
      history: stats.rows,
    });
  });

  // WashOut team
  const team = async () => ({ items: (await deps.pool.query(
    `SELECT u.id, ${NAME} AS name, u.phone, u.platform_role AS role FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE u.platform_role IS NOT NULL ORDER BY u.platform_role, name`)).rows });
  r.get('/admin/team', ...can('team'), async (_req, res) => { res.json(await team()); });
  r.put('/admin/team', ...can('team'), async (req, res) => {
    const b = z.object({ phone: phoneSchema, role: z.enum(PLATFORM_ROLES).nullable() }).parse(req.body), actor = userOf(req).id;
    await inTransaction(deps.pool, async (db) => {
      const u = (await db.query('SELECT id, status, platform_role FROM users WHERE phone = $1 FOR UPDATE', [b.phone])).rows[0];
      if (!u) throw new ApiError(404, 'NO_ACCOUNT', 'Nobody has an account with this number. Ask them to sign up first.');
      // Nobody can lock themselves out, so there is always at least one admin.
      if (u.id === actor) throw new ApiError(409, 'OWN_ACCOUNT', "You can't change your own role. Ask another admin.");
      if (u.status !== 'active') throw new ApiError(409, 'ACCOUNT_SUSPENDED', 'This account is suspended. Restore it first.');
      if (u.platform_role === b.role) return;
      await db.query('UPDATE users SET platform_role = $2 WHERE id = $1', [u.id, b.role]);
      await audit(db, { actor, action: 'user.role_changed', type: 'user', id: u.id, details: { from: u.platform_role, to: b.role } });
    });
    res.json(await team());
  });

  // Audit log
  r.get('/admin/audit', ...can('audit'), async (req, res) => {
    const f = z.object({ type: z.enum(['business', 'user', 'booking', 'settings', 'vehicle_type', 'staff']).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(req.query);
    const [items, total] = await Promise.all([
      deps.pool.query(
        `SELECT a.id, a.action, a.target_type AS "targetType", a.target_id AS "targetId", a.reason, a.details, a.created_at AS at, a.actor_user_id IS NULL AS system,
           CASE WHEN u.status = 'deleted' THEN 'Deleted account' ELSE ${NAME} END AS by,
           CASE a.target_type WHEN 'business' THEN (SELECT name FROM businesses WHERE id::text = a.target_id) WHEN 'booking' THEN (SELECT reference FROM bookings WHERE id::text = a.target_id) WHEN 'review' THEN (SELECT reference FROM bookings WHERE id::text = a.target_id)
             WHEN 'vehicle_type' THEN (SELECT name FROM vehicle_categories WHERE id::text = a.target_id) WHEN 'user' THEN (SELECT nullif(name, '') FROM users WHERE id::text = a.target_id) END AS target
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN customer_profiles p ON p.user_id = u.id
         WHERE ($1::text IS NULL OR a.target_type = $1) ORDER BY a.id DESC LIMIT ${PAGE} OFFSET $2`, [f.type ?? null, (f.page - 1) * PAGE]),
      deps.pool.query('SELECT count(*)::int AS n FROM audit_logs WHERE ($1::text IS NULL OR target_type = $1)', [f.type ?? null]),
    ]);
    res.json({ items: items.rows, total: total.rows[0].n, page: f.page, pageSize: PAGE });
  });
  return r;
}
