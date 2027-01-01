import { Router } from 'express';
import { z } from 'zod';
import { adminAbilities, requireAdmin } from '../lib/adminAccess.ts';
import type { Db, Deps } from '../lib/context.ts';
import { notFound } from '../lib/errors.ts';
import { settings } from '../lib/settings.ts';
import { addDays, nairobiDate } from '../lib/time.ts';
import { CUSTOMER, NAME, digits, plate } from './adminOps.ts';
import { userOf } from './auth.ts';

const local = (column: string) => `(${column} AT TIME ZONE 'Africa/Nairobi')::date`;
const DONE = `('completed','ready_for_collection','collected')`;
const period = z.object({ days: z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)])).default(30) });

export interface Watched { id: string; name: string; area: string | null; reasons: string[] }
interface WatchRow { id: string; name: string; area: string | null; created_at: Date; bookings: number; cancelled: number; missed: number; recent: number; rating: number | null; reviews: number; payout: boolean; plan_ends: Date | null }

/** Approved car washes that may need a call, the most worrying first. Each reason is a fact from the last 30 days. */
async function watchList(deps: Deps): Promise<Watched[]> {
  const now = deps.now(), test = deps.payments?.test ?? false, paying = !!deps.payments && (await settings(deps)).paymentsOpen;
  const rows = (await deps.pool.query<WatchRow>(
    `SELECT b.id, b.name, b.created_at, (SELECT area FROM business_locations WHERE business_id = b.id ORDER BY name LIMIT 1) AS area,
       k.bookings, k.cancelled, k.missed, k.recent, r.rating, r.reviews,
       EXISTS (SELECT 1 FROM payout_accounts a WHERE a.business_id = b.id AND a.test = $2) AS payout,
       (SELECT max(ends_at) FROM plan_payments p WHERE p.business_id = b.id AND p.test = $2 AND p.status = 'paid' AND p.ends_at > $1) AS plan_ends
     FROM businesses b
     CROSS JOIN LATERAL (SELECT count(*)::int AS bookings, count(*) FILTER (WHERE k.status = 'cancelled')::int AS cancelled,
         count(*) FILTER (WHERE k.status IN ('pending_confirmation','confirmed') AND k.ends_at < $1)::int AS missed, count(*) FILTER (WHERE k.starts_at > $1::timestamptz - interval '14 days')::int AS recent
       FROM bookings k JOIN business_locations l ON l.id = k.location_id WHERE l.business_id = b.id AND k.starts_at > $1::timestamptz - interval '30 days') k
     CROSS JOIN LATERAL (SELECT avg(v.stars)::float8 AS rating, count(*)::int AS reviews FROM reviews v JOIN business_locations l ON l.id = v.location_id WHERE l.business_id = b.id AND v.hidden_at IS NULL) r
     WHERE b.status = 'approved' ORDER BY b.name`, [now, test])).rows;
  const DAY = 86_400_000;
  return rows.map((b) => {
    const reasons: [weight: number, text: string][] = [], left = b.plan_ends && Math.ceil((b.plan_ends.getTime() - now.getTime()) / DAY);
    if (b.missed) reasons.push([5, `${b.missed} booked car${b.missed === 1 ? '' : 's'} never marked as received`]);
    if (b.reviews >= 3 && b.rating! < 3.5) reasons.push([4, `Rated ${b.rating!.toFixed(1)} from ${b.reviews} reviews`]);
    if (b.bookings >= 4 && b.cancelled / b.bookings >= 0.25) reasons.push([3, `${b.cancelled} of ${b.bookings} bookings cancelled`]);
    if (paying && !b.payout) reasons.push([2, 'No payout details, so customers cannot pay in the app']);
    if (left && left <= 7) reasons.push([2, `Monthly plan ends in ${left} day${left === 1 ? '' : 's'}`]);
    if (!b.recent && now.getTime() - b.created_at.getTime() > 14 * DAY) reasons.push([1, 'No bookings in 14 days']);
    return { id: b.id, name: b.name, area: b.area, weight: reasons.reduce((n, [w]) => n + w, 0), reasons: reasons.map(([, t]) => t) };
  }).filter((b) => b.weight).sort((a, b) => b.weight - a.weight).slice(0, 8).map(({ weight: _, ...b }) => b);
}

/** The latest things that happened at any car wash. No customer names, since not every role may see them. */
const latest = (db: Db) => db.query(
  `SELECT e.id::text, e.created_at AS at, CASE WHEN e.type = 'rescheduled' THEN 'moved' WHEN e.from_status IS NULL THEN 'booked' ELSE e.to_status END AS what,
     k.id AS "bookingId", k.registration, k.starts_at AS "startsAt", k.total_kes AS "totalKes", k.source, b.name AS "businessName"
   FROM booking_events e JOIN bookings k ON k.id = e.booking_id JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id
   WHERE e.type = 'rescheduled' OR (e.type = 'status' AND (e.from_status IS NULL OR e.to_status IN ('vehicle_received','collected','cancelled'))) ORDER BY e.id DESC LIMIT 12`);

/** WashOut's own money between two days: its commission and the plans car washes bought. Money passed on to car washes is not income. */
async function money(deps: Deps, from: string, to: string) {
  const args = [from, to, deps.payments?.test ?? false];
  const [paid, back, plans, growth] = await Promise.all([
    deps.pool.query(`SELECT coalesce(sum(commission_cents), 0)::float8 AS "commissionCents", coalesce(sum(amount_kes), 0)::float8 AS "paidKes", count(*)::int AS payments FROM payments WHERE test = $3 AND status = 'paid' AND ${local('paid_at')} BETWEEN $1 AND $2`, args),
    deps.pool.query(`SELECT coalesce(sum(amount_kes), 0)::float8 AS "refundedKes", count(*)::int AS refunds FROM payments WHERE test = $3 AND status = 'refunded' AND ${local('refunded_at')} BETWEEN $1 AND $2`, args),
    deps.pool.query(`SELECT coalesce(sum(amount_kes), 0)::float8 AS "planKes", coalesce(sum(fee_cents), 0)::float8 AS "planFeeCents", count(*)::int AS "plansSold" FROM plan_payments WHERE test = $3 AND status = 'paid' AND ${local('paid_at')} BETWEEN $1 AND $2`, args),
    deps.pool.query(`SELECT (SELECT count(*)::int FROM users u WHERE ${CUSTOMER} AND ${local('u.created_at')} BETWEEN $1 AND $2) AS "newCustomers", (SELECT count(*)::int FROM bookings k WHERE k.source = 'app' AND k.status <> 'cancelled' AND ${local('k.starts_at')} BETWEEN $1 AND $2) AS "appBookings",
      (SELECT coalesce(sum(k.total_kes), 0)::float8 FROM bookings k WHERE k.status IN ${DONE} AND ${local('k.starts_at')} BETWEEN $1 AND $2) AS "washedKes"`, [from, to]),
  ]);
  const t = { ...paid.rows[0], ...back.rows[0], ...plans.rows[0], ...growth.rows[0] };
  return { ...t, incomeCents: t.commissionCents + t.planKes * 100 - t.planFeeCents };
}

export function adminInsightRoutes(deps: Deps) {
  const r = Router(), can = (a: Parameters<typeof requireAdmin>[1]) => requireAdmin(deps, a);

  r.get('/admin/live', ...can('overview'), async (_req, res) => {
    const [feed, watch] = await Promise.all([latest(deps.pool), watchList(deps)]);
    res.json({ feed: feed.rows, watch });
  });

  r.get('/admin/finance', ...can('finance'), async (req, res) => {
    const { days } = period.parse(req.query), to = nairobiDate(deps.now()), from = addDays(to, 1 - days), test = deps.payments?.test ?? false;
    const [now, before, byDay, top, refunds, plans] = await Promise.all([
      money(deps, from, to), money(deps, addDays(from, -days), addDays(from, -1)),
      deps.pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS date,
          (SELECT coalesce(sum(commission_cents), 0)::float8 FROM payments WHERE test = $3 AND status = 'paid' AND ${local('paid_at')} = d::date) AS "commissionCents",
          (SELECT coalesce(sum(amount_kes * 100 - coalesce(fee_cents, 0)), 0)::float8 FROM plan_payments WHERE test = $3 AND status = 'paid' AND ${local('paid_at')} = d::date) AS "planCents"
        FROM generate_series($1::date, $2::date, '1 day') d ORDER BY d`, [from, to, test]),
      deps.pool.query(`SELECT b.id, b.name, count(*)::int AS payments, sum(p.amount_kes)::float8 AS "paidKes", sum(p.commission_cents)::float8 AS "commissionCents"
        FROM payments p JOIN bookings k ON k.id = p.booking_id JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id
        WHERE p.test = $3 AND p.status = 'paid' AND ${local('p.paid_at')} BETWEEN $1 AND $2 GROUP BY b.id ORDER BY 4 DESC, b.name LIMIT 10`, [from, to, test]),
      deps.pool.query(`SELECT p.reference, p.amount_kes AS "amountKes", p.status, p.refund_started_at AS "startedAt", p.refund_problem AS problem, k.id AS "bookingId", k.registration, b.name AS "businessName"
        FROM payments p JOIN bookings k ON k.id = p.booking_id JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id
        WHERE p.test = $1 AND p.status IN ('refunding','refunded') ORDER BY (p.status = 'refunding') DESC, p.refund_started_at DESC NULLS LAST LIMIT 10`, [test]),
      deps.pool.query(`SELECT b.id, b.name, (array_agg(p.plan ORDER BY p.starts_at, p.ends_at))[1] AS plan, max(p.ends_at) AS "endsAt" FROM plan_payments p JOIN businesses b ON b.id = p.business_id WHERE p.test = $1 AND p.status = 'paid' AND p.ends_at > $2 GROUP BY b.id ORDER BY 3`, [test, deps.now()]),
    ]);
    res.json({ from, to, payments: !deps.payments ? 'off' : test ? 'test' : 'live', now, before, days: byDay.rows, top: top.rows, refunds: refunds.rows, plans: plans.rows });
  });

  /** How one car wash is doing. Only roles that may see money get the payment figures. */
  r.get('/admin/businesses/:id/performance', ...can('businesses'), async (req, res) => {
    const id = z.uuid().parse(req.params.id), { days } = period.parse(req.query), to = nairobiDate(deps.now()), from = addDays(to, 1 - days), test = deps.payments?.test ?? false;
    if (!(await deps.pool.query('SELECT 1 FROM businesses WHERE id = $1', [id])).rowCount) throw notFound('Business');
    const k = `bookings k JOIN business_locations l ON l.id = k.location_id AND l.business_id = $1`, day = local('k.starts_at');
    const count = (a: string, b: string) => deps.pool.query(`SELECT count(*) FILTER (WHERE k.status <> 'cancelled')::int AS bookings, count(*) FILTER (WHERE k.status IN ${DONE})::int AS finished, count(*) FILTER (WHERE k.status = 'cancelled')::int AS cancelled,
        count(*) FILTER (WHERE k.status IN ('pending_confirmation','confirmed') AND k.ends_at < $4)::int AS missed, coalesce(sum(k.total_kes) FILTER (WHERE k.status IN ${DONE}), 0)::float8 AS "washedKes" FROM ${k} WHERE ${day} BETWEEN $2 AND $3`, [id, a, b, deps.now()]).then((x) => x.rows[0]);
    const [now, before, byDay, hours, rating, payout, plan, paid] = await Promise.all([
      count(from, to), count(addDays(from, -days), addDays(from, -1)),
      deps.pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS date, count(x.id)::int AS bookings FROM generate_series($2::date, $3::date, '1 day') d LEFT JOIN (SELECT k.id, ${day} AS day FROM ${k} WHERE k.status <> 'cancelled') x ON x.day = d::date GROUP BY d ORDER BY d`, [id, from, to]),
      deps.pool.query(`SELECT extract(dow FROM t)::int AS weekday, extract(hour FROM t)::int AS hour, count(*)::int AS count FROM (SELECT k.starts_at AT TIME ZONE 'Africa/Nairobi' AS t FROM ${k} WHERE k.status <> 'cancelled' AND ${day} BETWEEN $2 AND $3) x GROUP BY 1, 2 ORDER BY 1, 2`, [id, from, to]),
      deps.pool.query(`SELECT avg(v.stars)::float8 AS rating, count(*)::int AS reviews FROM reviews v JOIN business_locations l ON l.id = v.location_id WHERE l.business_id = $1 AND v.hidden_at IS NULL`, [id]),
      deps.pool.query('SELECT 1 FROM payout_accounts WHERE business_id = $1 AND test = $2', [id, test]),
      deps.pool.query(`SELECT (array_agg(plan ORDER BY starts_at, ends_at))[1] AS plan, max(ends_at) AS ends FROM plan_payments WHERE business_id = $1 AND test = $2 AND status = 'paid' AND ends_at > $3`, [id, test, deps.now()]),
      deps.pool.query(`SELECT coalesce(sum(p.amount_kes), 0)::float8 AS "paidKes", coalesce(sum(p.commission_cents), 0)::float8 AS "commissionCents" FROM payments p JOIN ${k} ON k.id = p.booking_id WHERE p.test = $4 AND p.status = 'paid' AND ${local('p.paid_at')} BETWEEN $2 AND $3`, [id, from, to, test]),
    ]);
    const sees = adminAbilities(userOf(req).platformRole).includes('finance');
    res.json({ now, before, days: byDay.rows, hours: hours.rows, ...rating.rows[0], payoutReady: !!payout.rowCount, plan: plan.rows[0].plan, planEndsAt: plan.rows[0].ends, money: sees ? paid.rows[0] : null });
  });

  /** One search for the whole platform. Customers are left out for roles that may not open them. */
  r.get('/admin/find', ...can('overview'), async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(2).max(60) }).parse(req.query), may = adminAbilities(userOf(req).platformRole), number = digits(q), p = plate(q);
    const none = Promise.resolve({ rows: [] as unknown[] });
    const [businesses, bookings, customers] = await Promise.all([
      may.includes('businesses') ? deps.pool.query(`SELECT b.id, b.name, b.status, (SELECT area FROM business_locations WHERE business_id = b.id ORDER BY name LIMIT 1) AS area FROM businesses b WHERE strpos(lower(b.name), lower($1)) > 0 OR strpos(b.phone, $2) > 0 ORDER BY (b.status = 'approved') DESC, b.name LIMIT 5`, [q, number]) : none,
      may.includes('bookings') ? deps.pool.query(`SELECT k.id, k.reference, k.registration, k.status, k.starts_at AS "startsAt", b.name AS "businessName" FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id WHERE strpos(replace(k.registration, ' ', ''), $1) > 0 OR strpos(k.reference, $1) > 0 ORDER BY k.starts_at DESC LIMIT 6`, [p]) : none,
      may.includes('customers') ? deps.pool.query(`SELECT u.id, ${NAME} AS name, u.phone FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE ${CUSTOMER} AND (strpos(lower(${NAME}), lower($1)) > 0 OR strpos(u.phone, $2) > 0) ORDER BY 2 LIMIT 5`, [q, number]) : none,
    ]);
    res.json({ businesses: businesses.rows, bookings: bookings.rows, customers: customers.rows });
  });
  return r;
}
