import { Router } from 'express';
import { z } from 'zod';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { stampCards } from '../lib/loyalty.ts';
import { phoneSchema } from '../lib/phone.ts';
import { MINUTE, addDays, formatNairobi, nairobiDate } from '../lib/time.ts';
import { requireUser, userOf } from './auth.ts';
import { HOLDS_BAY, daySlots, findFreeBay } from './availability.ts';
import { TRANSITIONS, addEvent, assertSlot, isOverlap, newReference, slotTaken, type Status } from './bookings.ts';
import { deliver, notify } from './notifications.ts';
import { member } from './staff.ts';
import { registration } from './vehicles.ts';

/** Wash-bay staff only move the wash itself along. */
const WASH_BAY_CAN_SET: Status[] = ['waiting', 'washing', 'quality_inspection', 'completed'];
const updateText: Partial<Record<Status, [string, (name: string, ref: string) => string]>> = {
  confirmed: ['Booking confirmed', (n, r) => `${n} confirmed your booking ${r}.`],
  vehicle_received: ['Vehicle received', (n, r) => `${n} received your vehicle for booking ${r}.`],
  washing: ['Wash started', (n, r) => `${n} started your wash for booking ${r}.`],
  ready_for_collection: ['Ready for collection', (n, r) => `Your vehicle is ready at ${n}. Booking ${r}.`],
  collected: ['Thank you', (n) => `Thank you for washing with ${n}. See you again soon.`],
  cancelled: ['Booking cancelled', (n, r) => `${n} cancelled your booking ${r}.`],
};

// Contact details are for staff who deal with customers, not for wash-bay staff (PRD 6.4).
const SELECT = `
  SELECT k.id, k.reference, k.source, k.status, k.starts_at AS "startsAt", k.ends_at AS "endsAt", k.total_kes AS "totalKes", k.reward_kes AS "rewardKes", k.registration, k.vehicle_label AS "vehicleLabel",
    c.name AS "categoryName", v.notes AS "vehicleNotes", k.cancel_reason AS "cancelReason", k.location_id AS "locationId", l.name AS "locationName", l.business_id AS "businessId",
    k.bay_id AS "bayId", w.name AS "bayName", k.assigned_staff_id AS "assignedStaffId",
    (SELECT coalesce(p.full_name, nullif(u.name,''), 'Staff member') FROM business_staff s JOIN users u ON u.id = s.user_id LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE s.id = k.assigned_staff_id) AS "assignedTo",
    CASE WHEN me.role <> 'wash_bay' THEN coalesce(cp.full_name, k.walk_in_name) END AS "customerName",
    CASE WHEN me.role <> 'wash_bay' THEN coalesce(cu.phone, k.walk_in_phone) END AS "customerPhone",
    (SELECT json_agg(json_build_object('serviceId', s.service_id, 'name', s.name, 'priceKes', s.price_kes, 'durationMinutes', s.duration_minutes) ORDER BY s.name) FROM booking_services s WHERE s.booking_id = k.id) AS services,
    (SELECT json_agg(json_build_object('type', e.type, 'status', e.to_status, 'at', e.created_at, 'by', CASE WHEN e.actor_role = 'customer' THEN 'Customer' WHEN e.actor_role = 'washout' THEN 'WashOut' ELSE coalesce(ep.full_name, nullif(eu.name,''), 'Staff member') END) ORDER BY e.id)
      FROM booking_events e LEFT JOIN users eu ON eu.id = e.actor_user_id LEFT JOIN customer_profiles ep ON ep.user_id = e.actor_user_id WHERE e.booking_id = k.id) AS events
  FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN wash_bays w ON w.id = k.bay_id JOIN vehicle_categories c ON c.id = k.category_id
  JOIN business_staff me ON me.business_id = l.business_id AND me.user_id = $1 AND me.status = 'active'
  LEFT JOIN vehicles v ON v.id = k.vehicle_id LEFT JOIN users cu ON cu.id = k.customer_id LEFT JOIN customer_profiles cp ON cp.user_id = k.customer_id`;

export function businessBookingRoutes(deps: Deps) {
  const r = Router();
  const auth = requireUser(deps);
  const load = async (userId: string, where: string, args: unknown[]) =>
    (await deps.pool.query(`${SELECT} WHERE ${where}`, [userId, ...args])).rows.map((x) => ({ ...x, next: TRANSITIONS[x.status as Status] }));
  const one = async (userId: string, id: string) => {
    const b = (await load(userId, 'k.id = $2', [id]))[0];
    if (!b) throw notFound('Booking');
    return b;
  };
  const idOf = (v: unknown) => z.uuid().parse(v);
  /** Same order as customer bookings: the location first, then the booking. */
  const lockLocation = async (db: Db, id: string, column: 'location' | 'booking') => (await db.query(
    `SELECT l.*, b.name AS business_name, b.status AS business_status FROM business_locations l JOIN businesses b ON b.id = l.business_id
     WHERE l.id = ${column === 'location' ? '$1' : '(SELECT location_id FROM bookings WHERE id = $1)'} FOR UPDATE OF l`, [id])).rows[0];

  r.get('/business/bookings', auth, async (req, res) => {
    const today = nairobiDate(deps.now());
    const q = z.object({ date: z.iso.date().default(today), to: z.iso.date().optional(), businessId: z.uuid().optional(), locationId: z.uuid().optional(), open: z.enum(['true', 'false']).optional() }).parse(req.query);
    if (q.to && (q.to < q.date || q.to > addDays(q.date, 31))) throw new ApiError(400, 'INVALID_INPUT', 'Choose up to one month.');
    // "open" also returns vehicles from earlier days that are still at the car wash, so none is forgotten.
    res.json({ items: await load(userOf(req).id,
      `($4::uuid IS NULL OR l.business_id = $4) AND ($5::uuid IS NULL OR l.id = $5)
       AND ((k.starts_at AT TIME ZONE 'Africa/Nairobi')::date BETWEEN $2 AND $3
         OR ($6 AND (k.starts_at AT TIME ZONE 'Africa/Nairobi')::date < $2 AND k.status NOT IN ('collected','cancelled')))
       ORDER BY k.starts_at, k.reference LIMIT 1000`, [q.date, q.to ?? q.date, q.businessId ?? null, q.locationId ?? null, q.open === 'true']) });
  });
  /** Finds a booking on any day by number plate or reference, and for people who deal with customers, by name or phone. */
  r.get('/business/:id/find', auth, async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(2).max(60) }).parse(req.query), like = (v: string) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
    // 0712 345 678 is stored as +254712345678.
    const digits = q.replace(/[\s+-]/g, ''), number = /^\d{4,}$/.test(digits) ? digits.replace(/^0/, '') : null;
    res.json({ items: await load(userOf(req).id,
      `l.business_id = $2 AND (replace(k.registration, ' ', '') ILIKE $3 OR k.reference ILIKE $4
         OR (me.role <> 'wash_bay' AND (coalesce(cp.full_name, k.walk_in_name) ILIKE $4 OR coalesce(cu.phone, k.walk_in_phone) LIKE $5)))
       ORDER BY abs(extract(epoch FROM k.starts_at - $6::timestamptz)), k.reference LIMIT 8`, [idOf(req.params.id), like(q.replace(/\s/g, '')), like(q), number && like(number), deps.now()]) });
  });
  r.get('/business/bookings/:id', auth, async (req, res) => { res.json(await one(userOf(req).id, idOf(req.params.id))); });

  r.post('/business/bookings/:id/status', auth, async (req, res) => {
    const id = idOf(req.params.id), userId = userOf(req).id;
    const { status, reason } = z.object({
      status: z.enum(Object.keys(TRANSITIONS) as [Status, ...Status[]]), reason: z.string().trim().min(3).max(200).optional(),
    }).parse(req.body);
    const m = await member(deps.pool, req, { booking: id }, 'work');
    const sms = await inTransaction(deps.pool, async (db) => {
      const b = (await db.query(
        `SELECT k.*, z.name, z.id AS business_id FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN businesses z ON z.id = l.business_id WHERE k.id = $1 FOR UPDATE OF k`, [id])).rows[0];
      if (m.role === 'wash_bay' && !WASH_BAY_CAN_SET.includes(status)) throw new ApiError(403, 'NOT_ALLOWED', "Your role can't make this change.");
      if (!TRANSITIONS[b.status as Status].includes(status)) {
        throw new ApiError(409, 'INVALID_STATUS_CHANGE', 'Someone already updated this booking. Check its status.', { current: b.status });
      }
      if (status === 'cancelled' && !reason) throw new ApiError(400, 'REASON_REQUIRED', 'Give a reason for cancelling.');
      await db.query('UPDATE bookings SET status = $2, cancel_reason = $3 WHERE id = $1', [id, status, status === 'cancelled' ? reason : null]);
      await addEvent(db, { bookingId: id, from: b.status, to: status, actor: userId, role: m.role, details: reason ? { reason } : {}, at: deps.now() });
      const text = updateText[status];
      if (!text || !b.customer_id) return null;
      // Said only for the wash that filled the card, not again while the free wash waits.
      const card = status === 'collected' && b.reward_kes === 0 ? (await stampCards(db, b.customer_id, b.business_id))[0] : undefined;
      const earned = card && card.freeWashes > 0 && card.stamps === 0 ? ` You have earned a free wash, worth up to KES ${card.maxKes.toLocaleString('en-KE')}.` : '';
      return notify(db, b.customer_id, id, text[0], text[1](b.name, b.reference) + earned);
    });
    await deliver(deps, sms);
    res.json(await one(userId, id));
  });

  r.put('/business/bookings/:id/assign', auth, async (req, res) => {
    const id = idOf(req.params.id), userId = userOf(req).id;
    const b = z.object({ bayId: z.uuid().optional(), staffId: z.uuid().nullable().optional() }).parse(req.body);
    const m = await member(deps.pool, req, { booking: id }, 'assign');
    await inTransaction(deps.pool, async (db) => {
      const loc = await lockLocation(db, id, 'booking');
      const k = (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!HOLDS_BAY.includes(k.status)) throw new ApiError(409, 'INVALID_STATUS_CHANGE', 'This booking is already finished.');
      if (b.bayId && !(await db.query('SELECT 1 FROM wash_bays WHERE id = $1 AND location_id = $2 AND active', [b.bayId, loc.id])).rowCount) throw notFound('Bay');
      if (b.staffId && !(await db.query(`SELECT 1 FROM business_staff WHERE id = $1 AND business_id = $2 AND status = 'active'`, [b.staffId, m.businessId])).rowCount) throw notFound('Staff member');
      await db.query('UPDATE bookings SET bay_id = $2, assigned_staff_id = $3 WHERE id = $1', [id, b.bayId ?? k.bay_id, b.staffId === undefined ? k.assigned_staff_id : b.staffId]);
      await addEvent(db, { bookingId: id, type: 'assigned', from: k.status, to: k.status, actor: userId, role: m.role, details: b, at: deps.now() });
    }).catch((e) => { throw isOverlap(e) ? new ApiError(409, 'BAY_BUSY', 'That bay is booked at this time. Choose another.') : e; });
    res.json(await one(userId, id));
  });

  /** For late arrivals and changes agreed with the customer. The customer cut-off does not apply to staff. */
  r.post('/business/bookings/:id/move', auth, async (req, res) => {
    const id = idOf(req.params.id), userId = userOf(req).id;
    const { startsAt } = z.object({ startsAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)) }).parse(req.body);
    const m = await member(deps.pool, req, { booking: id }, 'desk');
    const sms = await inTransaction(deps.pool, async (db) => {
      const loc = await lockLocation(db, id, 'booking');
      const k = (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!['pending_confirmation', 'confirmed'].includes(k.status)) throw new ApiError(409, 'INVALID_STATUS_CHANGE', 'Only bookings that have not started can be moved.');
      const length = k.ends_at - k.starts_at, endsAt = new Date(startsAt.getTime() + length);
      await assertSlot(db, loc, startsAt, length / MINUTE, deps.now(), id);
      const bay = await findFreeBay(db, loc.id, startsAt, endsAt, id);
      if (!bay) throw slotTaken();
      await db.query('UPDATE bookings SET starts_at=$2, ends_at=$3, bay_id=$4 WHERE id=$1', [id, startsAt, endsAt, bay]);
      await addEvent(db, { bookingId: id, type: 'rescheduled', from: k.status, to: k.status, actor: userId, role: m.role, details: { from: k.starts_at, to: startsAt }, at: deps.now() });
      return k.customer_id ? notify(db, k.customer_id, id, 'Booking moved', `${loc.business_name} moved booking ${k.reference} to ${formatNairobi(startsAt)}.`) : null;
    }).catch((e) => { throw isOverlap(e) ? slotTaken() : e; });
    await deliver(deps, sms);
    res.json(await one(userId, id));
  });
  r.get('/business/bookings/:id/slots', auth, async (req, res) => {
    const id = idOf(req.params.id), { date } = z.object({ date: z.iso.date() }).parse(req.query);
    await member(deps.pool, req, { booking: id }, 'desk');
    const b = (await deps.pool.query(`SELECT l.*, k.starts_at, k.ends_at FROM bookings k JOIN business_locations l ON l.id = k.location_id WHERE k.id = $1`, [id])).rows[0];
    res.json({ date, slots: await daySlots(deps.pool, b, date, (b.ends_at - b.starts_at) / MINUTE, deps.now(), id) });
  });

  // Walk-ins share the same bays as bookings, so neither can push the other out.
  const walkIn = z.object({ categoryId: z.uuid('Choose the vehicle type.'), serviceIds: z.array(z.uuid()).min(1, 'Choose a service.').max(10) });
  async function plan(db: Db, loc: any, w: z.infer<typeof walkIn>) {
    const ids = [...new Set(w.serviceIds)];
    const services = (await db.query(
      `SELECT s.id, s.name, s.kind, s.duration_minutes, p.price_kes FROM services s JOIN service_prices p ON p.service_id = s.id AND p.location_id = $2 AND p.category_id = $3
       WHERE s.id = ANY($1) AND s.active AND s.business_id = $4`, [ids, loc.id, w.categoryId, loc.business_id])).rows;
    if (services.length !== ids.length) throw new ApiError(409, 'SERVICE_UNAVAILABLE', "A service you chose has no price for this vehicle type.");
    const now = Math.ceil(deps.now().getTime() / MINUTE) * MINUTE;
    const length = services.reduce((n, s) => n + s.duration_minutes, 0) * MINUTE;
    const bays = (await db.query('SELECT id, name FROM wash_bays WHERE location_id = $1 AND active ORDER BY name', [loc.id])).rows;
    const busy = (await db.query(
      `SELECT bay_id, starts_at, ends_at, status FROM bookings WHERE location_id = $1 AND status = ANY($2)
         AND (ends_at > $3 OR (status IN ('washing','quality_inspection') AND ends_at > $3 - interval '12 hours')) ORDER BY starts_at`, [loc.id, HOLDS_BAY, new Date(now)])).rows;
    // The earliest gap long enough for this wash, over all open bays. A wash running late makes its bay the last choice.
    let best: { bay: any; start: number; late: boolean } | undefined;
    for (const bay of bays) {
      const booked = busy.filter((k) => k.bay_id === bay.id);
      // A wash that started before its booked time is in the bay now, so count its full length from now as well.
      const early = booked.filter((k) => ['washing', 'quality_inspection'].includes(k.status) && k.starts_at.getTime() > now)
        .map((k) => ({ ...k, starts_at: new Date(now), ends_at: new Date(now + k.ends_at.getTime() - k.starts_at.getTime()) }));
      const mine = [...early, ...booked];
      const late = mine.some((k) => k.ends_at.getTime() <= now);
      let start = now;
      for (const k of mine) { if (k.ends_at.getTime() > start && k.starts_at.getTime() < start + length) start = k.ends_at.getTime(); }
      if (!best || Number(late) < Number(best.late) || (late === best.late && start < best.start)) best = { bay, start, late };
    }
    if (!best) throw new ApiError(409, 'NO_BAYS', 'Open a bay first.');
    return { services, bay: best.bay, startsAt: new Date(best.start), endsAt: new Date(best.start + length), total: services.reduce((n, s) => n + s.price_kes, 0), now: best.start === now };
  }
  r.post('/business/locations/:id/walk-ins/plan', auth, async (req, res) => {
    const id = idOf(req.params.id), w = walkIn.parse(req.body);
    await member(deps.pool, req, { location: id }, 'desk');
    const p = await plan(deps.pool, (await deps.pool.query('SELECT * FROM business_locations WHERE id = $1', [id])).rows[0], w);
    res.json({ bayName: p.bay.name, startsAt: p.startsAt, endsAt: p.endsAt, totalKes: p.total, now: p.now });
  });
  r.post('/business/locations/:id/walk-ins', auth, async (req, res) => {
    const id = idOf(req.params.id), userId = userOf(req).id;
    const w = walkIn.extend({
      registration, vehicleLabel: z.string().trim().min(2, 'Enter the make and model.').max(80), requestKey: z.uuid(),
      name: z.string().trim().max(80).optional(), phone: z.string().trim().transform((v) => v || undefined).pipe(phoneSchema.optional()).optional(),
    }).parse(req.body);
    const m = await member(deps.pool, req, { location: id }, 'desk');
    const made = await inTransaction(deps.pool, async (db) => {
      const loc = await lockLocation(db, id, 'location');
      if (loc.business_status !== 'approved' || !loc.active) throw new ApiError(409, 'NOT_OPEN', 'Walk-ins open once WashOut approves the business.');
      const repeat = (await db.query(`SELECT id FROM bookings WHERE location_id = $1 AND request_key = $2 AND source = 'walk_in'`, [id, w.requestKey])).rows[0];
      if (repeat) return repeat.id as string;
      const p = await plan(db, loc, w), at = deps.now();
      const status: Status = p.now ? 'vehicle_received' : 'waiting';
      const bookingId = (await db.query(
        `INSERT INTO bookings (reference, source, location_id, bay_id, walk_in_name, walk_in_phone, registration, vehicle_label, category_id, status, starts_at, ends_at, total_kes, request_key, created_at)
         VALUES ($1,'walk_in',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [await newReference(db), id, p.bay.id, w.name || null, w.phone ?? null, w.registration, w.vehicleLabel, w.categoryId, status, p.startsAt, p.endsAt, p.total, w.requestKey, at])).rows[0].id as string;
      for (const s of p.services) {
        await db.query('INSERT INTO booking_services (booking_id, service_id, name, kind, price_kes, duration_minutes) VALUES ($1,$2,$3,$4,$5,$6)', [bookingId, s.id, s.name, s.kind, s.price_kes, s.duration_minutes]);
      }
      await addEvent(db, { bookingId, from: null, to: 'vehicle_received', actor: userId, role: m.role, at });
      if (status === 'waiting') await addEvent(db, { bookingId, from: 'vehicle_received', to: 'waiting', actor: userId, role: m.role, at });
      return bookingId;
    }).catch((e) => { throw isOverlap(e) ? slotTaken() : e; });
    res.status(201).json(await one(userId, made));
  });
  return r;
}
