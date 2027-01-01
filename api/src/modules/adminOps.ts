import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../lib/adminAccess.ts';
import { audit } from '../lib/audit.ts';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { addDays, formatNairobi, nairobiDate } from '../lib/time.ts';
import { userOf } from './auth.ts';
import { TRANSITIONS, addEvent, type Status } from './bookings.ts';
import { deliver, notify } from './notifications.ts';

const PAGE = 50;
const paged = z.object({ q: z.string().trim().max(80).default(''), page: z.coerce.number().int().min(1).max(10_000).default(1) });
export const NAME = `coalesce(p.full_name, nullif(u.name, ''))`;
/** Accounts that use the app as a customer. Car wash and WashOut staff count once they add a vehicle. */
export const CUSTOMER = `u.status <> 'deleted' AND (EXISTS (SELECT 1 FROM vehicles v WHERE v.customer_id = u.id)
  OR (u.platform_role IS NULL AND NOT EXISTS (SELECT 1 FROM business_staff m WHERE m.user_id = u.id AND m.status = 'active')))`;
const ON_SITE = `('vehicle_received','waiting','washing','quality_inspection','completed','ready_for_collection')`;
const DAY = `(k.starts_at AT TIME ZONE 'Africa/Nairobi')::date`;
/** "0712 345" and "+254712345" find the same number. Fewer than 4 digits is not treated as a phone search. */
export const digits = (q: string) => { const d = q.replace(/\D/g, '').replace(/^(254|0)/, ''); return d.length >= 4 && !/[a-z]/i.test(q) ? d : null; };
export const plate = (q: string) => q.toUpperCase().replace(/\s/g, '');

const BOOKING = `SELECT k.id, k.reference, k.source, k.status, k.starts_at AS "startsAt", k.ends_at AS "endsAt", k.created_at AS "createdAt", k.total_kes AS "totalKes", k.registration, k.vehicle_label AS "vehicleLabel",
    k.cancel_reason AS "cancelReason", b.id AS "businessId", b.name AS "businessName", b.phone AS "businessPhone", l.name AS "locationName", l.area, w.name AS "bayName",
    k.customer_id AS "customerId", coalesce(${NAME}, k.walk_in_name) AS "customerName", coalesce(u.phone, k.walk_in_phone) AS "customerPhone"
  FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id JOIN wash_bays w ON w.id = k.bay_id
  LEFT JOIN users u ON u.id = k.customer_id LEFT JOIN customer_profiles p ON p.user_id = k.customer_id`;

export function adminOpsRoutes(deps: Deps) {
  const r = Router(), can = (a: Parameters<typeof requireAdmin>[1]) => requireAdmin(deps, a);
  const idOf = (v: unknown) => z.uuid().parse(v);

  r.get('/admin/overview', ...can('overview'), async (_req, res) => {
    const now = deps.now(), today = nairobiDate(now), from = addDays(today, -13);
    const [business, people, day, days, late, errors] = await Promise.all([
      deps.pool.query(`SELECT count(*) FILTER (WHERE status = 'submitted')::int AS waiting, min(submitted_at) FILTER (WHERE status = 'submitted') AS "waitingSince", count(*) FILTER (WHERE status = 'approved')::int AS approved FROM businesses`),
      deps.pool.query(`SELECT count(*)::int AS customers, count(*) FILTER (WHERE u.created_at > $1::timestamptz - interval '7 days')::int AS "newCustomers" FROM users u WHERE ${CUSTOMER}`, [now]),
      deps.pool.query(`SELECT count(*) FILTER (WHERE k.status <> 'cancelled')::int AS bookings, count(*) FILTER (WHERE k.status = 'cancelled')::int AS cancelled, count(*) FILTER (WHERE k.source = 'walk_in' AND k.status <> 'cancelled')::int AS "walkIns",
        (SELECT count(*)::int FROM bookings WHERE status IN ${ON_SITE}) AS "onSite" FROM bookings k WHERE ${DAY} = $1`, [today]),
      deps.pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS date, count(k.id)::int AS bookings FROM generate_series($1::date,$2::date,'1 day') d LEFT JOIN bookings k ON ${DAY} = d::date AND k.status <> 'cancelled' GROUP BY d ORDER BY d`, [from, today]),
      deps.pool.query(`SELECT count(*) FILTER (WHERE status = 'pending_confirmation' AND starts_at > $1 AND starts_at < $1::timestamptz + interval '2 hours')::int AS unconfirmed,
        count(*) FILTER (WHERE status IN ('pending_confirmation','confirmed') AND ends_at < $1)::int AS missed FROM bookings WHERE starts_at > $1::timestamptz - interval '7 days'`, [now]),
      deps.pool.query(`SELECT count(*)::int AS n FROM system_errors WHERE created_at > now() - interval '24 hours'`),
    ]);
    res.json({ ...business.rows[0], ...people.rows[0], ...day.rows[0], ...late.rows[0], errors: errors.rows[0].n, days: days.rows });
  });

  // Customers
  r.get('/admin/customers', ...can('customers'), async (req, res) => {
    const f = paged.extend({ status: z.enum(['active', 'suspended']).optional() }).parse(req.query);
    const where = `${CUSTOMER} AND ($1::text IS NULL OR u.status = $1) AND ($2 = '' OR strpos(lower(${NAME}), lower($2)) > 0 OR (u.email_verified AND strpos(u.email, lower($2)) > 0) OR strpos(u.phone, $3) > 0
      OR EXISTS (SELECT 1 FROM vehicles v WHERE v.customer_id = u.id AND length($4) >= 3 AND strpos(replace(v.registration, ' ', ''), $4) > 0))`;
    const args = [f.status ?? null, f.q, digits(f.q), plate(f.q)], join = 'FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id';
    const [items, total] = await Promise.all([
      deps.pool.query(`SELECT u.id, ${NAME} AS name, u.phone, CASE WHEN u.email_verified THEN u.email END AS email, u.status, u.created_at AS "createdAt",
          (SELECT count(*)::int FROM bookings k WHERE k.customer_id = u.id) AS bookings ${join} WHERE ${where} ORDER BY u.created_at DESC, u.id LIMIT ${PAGE} OFFSET $5`, [...args, (f.page - 1) * PAGE]),
      deps.pool.query(`SELECT count(*)::int AS n ${join} WHERE ${where}`, args),
    ]);
    res.json({ items: items.rows, total: total.rows[0].n, page: f.page, pageSize: PAGE });
  });

  async function customer(id: string) {
    const u = (await deps.pool.query(
      `SELECT u.id, ${NAME} AS name, u.phone, CASE WHEN u.email_verified THEN u.email END AS email, u.status, u.created_at AS "createdAt", u.platform_role AS "platformRole"
       FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.status <> 'deleted'`, [id])).rows[0];
    if (!u) throw notFound('Customer');
    const [vehicles, bookings, totals, businesses, history] = await Promise.all([
      deps.pool.query(`SELECT v.id, v.registration, v.make, v.model, c.name AS "categoryName", v.archived_at IS NOT NULL AS removed FROM vehicles v JOIN vehicle_categories c ON c.id = v.category_id WHERE v.customer_id = $1 ORDER BY v.archived_at NULLS FIRST, v.created_at`, [id]),
      deps.pool.query(`${BOOKING} WHERE k.customer_id = $1 ORDER BY k.starts_at DESC LIMIT 20`, [id]),
      deps.pool.query(`SELECT count(*)::int AS bookings, count(*) FILTER (WHERE status = 'collected')::int AS finished, count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
        count(*) FILTER (WHERE status IN ('pending_confirmation','confirmed') AND ends_at > $2)::int AS upcoming FROM bookings WHERE customer_id = $1`, [id, deps.now()]),
      deps.pool.query(`SELECT b.id, b.name, m.role FROM business_staff m JOIN businesses b ON b.id = m.business_id WHERE m.user_id = $1 AND m.status = 'active' ORDER BY b.name`, [id]),
      deps.pool.query(`SELECT a.action, a.reason, a.created_at AS at, ${NAME} AS by FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN customer_profiles p ON p.user_id = u.id
        WHERE a.target_type = 'user' AND a.target_id = $1 ORDER BY a.id DESC LIMIT 50`, [id]),
    ]);
    return { ...u, vehicles: vehicles.rows, recent: bookings.rows, totals: totals.rows[0], businesses: businesses.rows, history: history.rows };
  }
  r.get('/admin/customers/:id', ...can('customers'), async (req, res) => { res.json(await customer(idOf(req.params.id))); });
  r.post('/admin/customers/:id/status', ...can('suspend'), async (req, res) => {
    const id = idOf(req.params.id), actor = userOf(req).id;
    const b = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(3, 'Give a reason.').max(300) }).parse(req.body);
    if (id === actor) throw new ApiError(409, 'OWN_ACCOUNT', "You can't suspend your own account.");
    await inTransaction(deps.pool, async (db) => {
      const u = (await db.query('SELECT status, platform_role FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!u || u.status === 'deleted') throw notFound('Customer');
      if (u.platform_role) throw new ApiError(409, 'WASHOUT_STAFF', 'This person works for WashOut. An admin must remove their role first.');
      if (u.status === b.status) throw new ApiError(409, 'INVALID_STATUS_CHANGE', `This account is already ${b.status}.`);
      await db.query('UPDATE users SET status = $2, updated_at = $3 WHERE id = $1', [id, b.status, deps.now()]);
      if (b.status === 'suspended') await db.query('DELETE FROM auth_sessions WHERE user_id = $1', [id]);
      await audit(db, { actor, action: b.status === 'suspended' ? 'user.suspended' : 'user.restored', type: 'user', id, reason: b.reason });
    });
    res.json(await customer(id));
  });

  // Bookings
  r.get('/admin/bookings', ...can('bookings'), async (req, res) => {
    const f = paged.extend({
      show: z.enum(['all', 'upcoming', 'active', 'finished', 'cancelled', 'late']).default('all'), date: z.iso.date().optional(), businessId: z.uuid().optional(),
    }).parse(req.query);
    const show = {
      all: 'true', cancelled: `k.status = 'cancelled'`, finished: `k.status = 'collected'`, active: `k.status IN ${ON_SITE}`,
      upcoming: `k.status IN ('pending_confirmation','confirmed') AND k.ends_at >= $1`, late: `k.status IN ('pending_confirmation','confirmed') AND k.ends_at < $1`,
    }[f.show];
    const where = `$1::timestamptz IS NOT NULL AND ${show} AND ($2::date IS NULL OR ${DAY} = $2) AND ($3::uuid IS NULL OR b.id = $3)
      AND ($4 = '' OR strpos(k.reference, upper($4)) > 0 OR strpos(lower(b.name), lower($4)) > 0 OR strpos(lower(coalesce(${NAME}, k.walk_in_name)), lower($4)) > 0
        OR strpos(coalesce(u.phone, k.walk_in_phone), $5) > 0 OR (length($6) >= 3 AND strpos(replace(k.registration, ' ', ''), $6) > 0))`;
    const args = [deps.now(), f.date ?? null, f.businessId ?? null, f.q, digits(f.q), plate(f.q)];
    const [items, total] = await Promise.all([
      deps.pool.query(`${BOOKING} WHERE ${where} ORDER BY k.starts_at ${f.show === 'upcoming' ? 'ASC' : 'DESC'}, k.id LIMIT ${PAGE} OFFSET $7`, [...args, (f.page - 1) * PAGE]),
      deps.pool.query(`SELECT count(*)::int AS n FROM (${BOOKING} WHERE ${where}) x`, args),
    ]);
    res.json({ items: items.rows, total: total.rows[0].n, page: f.page, pageSize: PAGE });
  });
  async function booking(id: string) {
    const b = (await deps.pool.query(`${BOOKING} WHERE k.id = $1`, [id])).rows[0];
    if (!b) throw notFound('Booking');
    const [services, events] = await Promise.all([
      deps.pool.query('SELECT name, price_kes AS "priceKes", duration_minutes AS "durationMinutes" FROM booking_services WHERE booking_id = $1 ORDER BY name', [id]),
      deps.pool.query(`SELECT e.type, e.to_status AS status, e.created_at AS at, e.actor_role AS role, ${NAME} AS by, e.details->>'reason' AS reason FROM booking_events e LEFT JOIN users u ON u.id = e.actor_user_id LEFT JOIN customer_profiles p ON p.user_id = u.id
        WHERE e.booking_id = $1 ORDER BY e.id`, [id]),
    ]);
    return { ...b, services: services.rows, events: events.rows, canCancel: TRANSITIONS[b.status as Status].includes('cancelled') };
  }
  r.get('/admin/bookings/:id', ...can('bookings'), async (req, res) => { res.json(await booking(idOf(req.params.id))); });
  r.post('/admin/bookings/:id/cancel', ...can('cancel'), async (req, res) => {
    const id = idOf(req.params.id), actor = userOf(req).id, { reason } = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(200) }).parse(req.body);
    const out = await inTransaction(deps.pool, async (db) => {
      const k = (await db.query(
        `SELECT k.*, z.name, z.phone FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN businesses z ON z.id = l.business_id WHERE k.id = $1 FOR UPDATE OF k`, [id])).rows[0];
      if (!k) throw notFound('Booking');
      if (!TRANSITIONS[k.status as Status].includes('cancelled')) throw new ApiError(409, 'INVALID_STATUS_CHANGE', "This booking can't be cancelled any more.");
      await db.query(`UPDATE bookings SET status = 'cancelled', cancel_reason = $2 WHERE id = $1`, [id, reason]);
      await addEvent(db, { bookingId: id, from: k.status, to: 'cancelled', actor, role: 'washout', details: { reason }, at: deps.now() });
      await audit(db, { actor, action: 'booking.cancelled', type: 'booking', id, reason, details: { from: k.status } });
      return { k, sms: k.customer_id ? await notify(db, k.customer_id, id, 'Booking cancelled', `WashOut cancelled your booking ${k.reference} at ${k.name}. Reason: ${reason}`) : null };
    });
    await Promise.all([deliver(deps, out.sms),
      out.k.phone ? deps.sms(out.k.phone, `WashOut: booking ${out.k.reference} for ${formatNairobi(out.k.starts_at)} was cancelled by WashOut. Reason: ${reason}`).catch(() => {}) : null]);
    res.json(await booking(id));
  });

  // Private notes on a business or customer
  const kinds = { businesses: ['business', 'businesses'], customers: ['user', 'customers'] } as const;
  for (const [path, [type, ability]] of Object.entries(kinds) as [keyof typeof kinds, (typeof kinds)[keyof typeof kinds]][]) {
    const list = async (id: string) => ({ items: (await deps.pool.query(
      `SELECT n.id, n.body, n.created_at AS at, ${NAME} AS by FROM admin_notes n LEFT JOIN users u ON u.id = n.author_id LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE n.target_type = $1 AND n.target_id = $2 ORDER BY n.created_at DESC LIMIT 100`, [type, id])).rows });
    r.get(`/admin/${path}/:id/notes`, ...can(ability), async (req, res) => { res.json(await list(idOf(req.params.id))); });
    r.post(`/admin/${path}/:id/notes`, ...can(ability), async (req, res) => {
      const id = idOf(req.params.id), { body } = z.object({ body: z.string().trim().min(2, 'Write a note.').max(1000) }).parse(req.body);
      const made = await deps.pool.query(
        `INSERT INTO admin_notes (target_type, target_id, body, author_id, created_at) SELECT $1, id, $3, $4, $5 FROM ${type === 'user' ? `users WHERE status <> 'deleted' AND` : 'businesses WHERE'} id = $2`, [type, id, body, userOf(req).id, deps.now()]);
      if (!made.rowCount) throw notFound(type === 'user' ? 'Customer' : 'Business');
      res.status(201).json(await list(id));
    });
  }
  return r;
}
