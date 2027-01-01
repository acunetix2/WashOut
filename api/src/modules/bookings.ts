import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { stampCards } from '../lib/loyalty.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { settings } from '../lib/settings.ts';
import { MINUTE, formatNairobi, nairobiDate } from '../lib/time.ts';
import { requirePhone, requireUser, userOf } from './auth.ts';
import { daySlots, findFreeBay } from './availability.ts';
import { deliver, notify, type PendingSms } from './notifications.ts';

export type Status = 'pending_confirmation' | 'confirmed' | 'vehicle_received' | 'waiting' | 'washing' | 'quality_inspection'
  | 'completed' | 'ready_for_collection' | 'collected' | 'cancelled';

export const TRANSITIONS: Record<Status, Status[]> = {
  pending_confirmation: ['confirmed', 'cancelled'],
  confirmed: ['vehicle_received', 'cancelled'],
  vehicle_received: ['waiting', 'washing', 'cancelled'],
  waiting: ['washing', 'cancelled'],
  washing: ['quality_inspection', 'completed'],
  quality_inspection: ['washing', 'completed'],
  completed: ['ready_for_collection'],
  ready_for_collection: ['collected'],
  collected: [],
  cancelled: [],
};

export const slotTaken = () => new ApiError(409, 'SLOT_UNAVAILABLE', 'That time was just taken. Please choose another.');
export const isOverlap = (e: unknown) => (e as { constraint?: string }).constraint === 'bookings_no_bay_overlap';

const SELECT = `
  SELECT k.id, k.reference, k.source, k.status, k.starts_at AS "startsAt", k.ends_at AS "endsAt", k.total_kes AS "totalKes", k.reward_kes AS "rewardKes",
    k.registration, k.vehicle_label AS "vehicleLabel", k.cancel_reason AS "cancelReason", k.created_at AS "createdAt",
    k.location_id AS "providerId", b.name AS "providerName", b.phone AS "providerPhone", l.area, l.address, l.lat, l.lng,
    l.photo_path AS "photoPath",
    l.cancel_cutoff_minutes, l.reschedule_cutoff_minutes,
    (SELECT json_build_object('stars', v.stars, 'comment', v.comment, 'reply', v.reply) FROM reviews v WHERE v.booking_id = k.id) AS review,
    EXISTS (SELECT 1 FROM payout_accounts a WHERE a.business_id = b.id AND NOT a.test) AS live_payout,
    (SELECT json_agg(json_build_object('serviceId', s.service_id, 'name', s.name, 'kind', s.kind, 'priceKes', s.price_kes,
      'durationMinutes', s.duration_minutes) ORDER BY s.name) FROM booking_services s WHERE s.booking_id = k.id) AS services,
    (SELECT json_agg(json_build_object('type', e.type, 'status', e.to_status, 'at', e.created_at) ORDER BY e.id)
      FROM booking_events e WHERE e.booking_id = k.id) AS events
  FROM bookings k JOIN business_locations l ON l.id = k.location_id JOIN businesses b ON b.id = l.business_id`;

const mayChange = (status: string, startsAt: Date, cutoff: number | null, now: Date) =>
  ['pending_confirmation', 'confirmed'].includes(status) && cutoff !== null && now.getTime() <= startsAt.getTime() - cutoff * MINUTE;

function present(row: any, deps: Deps) {
  const now = deps.now();
  const { cancel_cutoff_minutes: c, reschedule_cutoff_minutes: r, live_payout: livePayout, photoPath, ...rest } = row;
  // With a test key no money moves, so every car wash can be tried.
  return { ...rest, payInApp: row.totalKes > 0 && !!deps.payments && (deps.payments.test || livePayout), photoUrl: photoPath ? deps.storage.url(photoPath) : null, canCancel: mayChange(row.status, row.startsAt, c, now), canReschedule: mayChange(row.status, row.startsAt, r, now) };
}

export async function addEvent(db: Db, e: { bookingId: string; type?: string; from: string | null; to: string; actor: string; role: string; details?: object; at: Date }) {
  await db.query(
    `INSERT INTO booking_events (booking_id, type, from_status, to_status, actor_user_id, actor_role, details, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [e.bookingId, e.type ?? 'status', e.from, e.to, e.actor, e.role, e.details ?? {}, e.at]);
}
export async function newReference(db: Db) {
  for (;;) {
    const ref = `WO-${randomInt(100_000, 1_000_000)}`;
    if (!(await db.query('SELECT 1 FROM bookings WHERE reference = $1', [ref])).rowCount) return ref;
  }
}
export async function assertSlot(db: Db, loc: any, startsAt: Date, duration: number, now: Date, ignore?: string) {
  const slot = (await daySlots(db, loc, nairobiDate(startsAt), duration, now, ignore)).find((s) => s.startsAt.getTime() === startsAt.getTime());
  if (!slot) throw new ApiError(409, 'OUTSIDE_HOURS', "The car wash can't take a booking at that time. Please choose another.");
  if (!slot.available) throw slotTaken();
}
export const bookingsWhere = async (deps: Deps, where: string, args: unknown[]) =>
  (await deps.pool.query(`${SELECT} WHERE ${where}`, args)).rows.map((x) => present(x, deps));

export function bookingRoutes(deps: Deps) {
  const r = Router();
  const auth = requireUser(deps);
  const load = (where: string, args: unknown[]) => bookingsWhere(deps, where, args);
  const mine = async (id: string, userId: string) => {
    const [b] = await load('k.id = $1 AND k.customer_id = $2', [id, userId]);
    if (!b) throw notFound('Booking');
    return b;
  };

  r.post('/bookings', auth, requirePhone, async (req, res) => {
    const userId = userOf(req).id;
    const input = z.object({
      providerId: z.uuid(), vehicleId: z.uuid(), serviceIds: z.array(z.uuid()).min(1, 'Choose a service.').max(10),
      startsAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
      expectedTotalKes: z.number().int().nonnegative(), requestKey: z.uuid(), useReward: z.boolean().default(false),
    }).parse(req.body);
    await rateLimit(deps, `book:${userId}`, 20, 600);
    const now = deps.now(), rules = await settings(deps);
    const serviceIds = [...new Set(input.serviceIds)];
    let created = true;
    let sms: PendingSms | null = null;
    const id = await inTransaction(deps.pool, async (db) => {
      // Locking the location makes requests for the same car wash wait their turn.
      const loc = (await db.query(
        `SELECT l.*, b.name FROM business_locations l JOIN businesses b ON b.id = l.business_id
         WHERE l.id = $1 AND l.active AND b.status = 'approved' FOR UPDATE OF l`, [input.providerId])).rows[0];
      if (!loc) throw notFound('Car wash');
      const repeat = (await db.query('SELECT id FROM bookings WHERE customer_id = $1 AND request_key = $2', [userId, input.requestKey])).rows[0];
      if (repeat) { created = false; return repeat.id as string; }
      if (!rules.bookingsOpen) throw new ApiError(409, 'BOOKINGS_PAUSED', 'New bookings are paused for a short time. Please try again later.');
      if (rules.maxOpenBookings) {
        const open = (await db.query(`SELECT count(*)::int AS n FROM bookings WHERE customer_id = $1 AND status IN ('pending_confirmation','confirmed') AND ends_at > $2`, [userId, now])).rows[0].n;
        if (open >= rules.maxOpenBookings) throw new ApiError(409, 'TOO_MANY_BOOKINGS', `You can have ${rules.maxOpenBookings} upcoming booking${rules.maxOpenBookings > 1 ? 's' : ''} at a time. Cancel or finish one first.`);
      }
      const vehicle = (await db.query('SELECT * FROM vehicles WHERE id = $1 AND customer_id = $2 AND archived_at IS NULL FOR SHARE', [input.vehicleId, userId])).rows[0];
      if (!vehicle) throw notFound('Vehicle');
      const services = (await db.query(
        `SELECT s.id, s.name, s.kind, s.duration_minutes, p.price_kes FROM services s
         JOIN service_prices p ON p.service_id = s.id AND p.location_id = $2 AND p.category_id = $3
         WHERE s.id = ANY($1) AND s.active AND s.business_id = $4`, [serviceIds, loc.id, vehicle.category_id, loc.business_id])).rows;
      if (services.length !== serviceIds.length) {
        throw new ApiError(409, 'SERVICE_UNAVAILABLE', "A service you chose isn't available for this vehicle.");
      }
      const full = services.reduce((n, s) => n + s.price_kes, 0);
      let reward = 0;
      if (input.useReward) {
        // One at a time for each customer, so two bookings at different branches cannot use the same free wash.
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`reward:${userId}:${loc.business_id}`]);
        const card = (await stampCards(db, userId, loc.business_id))[0];
        if (!card?.freeWashes) throw new ApiError(409, 'NO_REWARD', "You don't have a free wash here right now.");
        reward = Math.min(full, card.maxKes);
      }
      const total = full - reward;
      if (total !== input.expectedTotalKes) {
        throw new ApiError(409, 'PRICE_CHANGED', `The price is now KES ${total.toLocaleString('en-KE')}. Please review it before booking.`, { totalKes: total });
      }
      const duration = services.reduce((n, s) => n + s.duration_minutes, 0);
      await assertSlot(db, loc, input.startsAt, duration, now);
      const endsAt = new Date(input.startsAt.getTime() + duration * MINUTE);
      const bay = await findFreeBay(db, loc.id, input.startsAt, endsAt);
      if (!bay) throw slotTaken();
      const status: Status = loc.confirmation_mode === 'instant' ? 'confirmed' : 'pending_confirmation';
      const reference = await newReference(db);
      const bookingId = (await db.query(
        `INSERT INTO bookings (reference, source, location_id, bay_id, customer_id, vehicle_id, registration, vehicle_label, category_id,
           status, starts_at, ends_at, total_kes, request_key, created_at, reward_kes)
         VALUES ($1,'app',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [reference, loc.id, bay, userId, vehicle.id, vehicle.registration, `${vehicle.make} ${vehicle.model}`, vehicle.category_id,
          status, input.startsAt, endsAt, total, input.requestKey, now, reward])).rows[0].id as string;
      for (const s of services) {
        await db.query('INSERT INTO booking_services (booking_id, service_id, name, kind, price_kes, duration_minutes) VALUES ($1,$2,$3,$4,$5,$6)',
          [bookingId, s.id, s.name, s.kind, s.price_kes, s.duration_minutes]);
      }
      await addEvent(db, { bookingId, from: null, to: status, actor: userId, role: 'customer', at: now });
      const when = formatNairobi(input.startsAt);
      sms = status === 'confirmed'
        ? await notify(db, userId, bookingId, 'Booking confirmed', `Your booking ${reference} at ${loc.name} is confirmed for ${when}.`)
        : await notify(db, userId, bookingId, 'Booking requested', `Your booking ${reference} at ${loc.name} for ${when} is waiting for the car wash to confirm.`);
      return bookingId;
    }).catch((e) => { throw isOverlap(e) ? slotTaken() : e; });
    await deliver(deps, sms);
    res.status(created ? 201 : 200).json(await mine(id, userId));
  });

  r.get('/bookings', auth, async (req, res) => {
    res.json({ items: await load('k.customer_id = $1 ORDER BY k.starts_at DESC LIMIT 200', [userOf(req).id]) });
  });
  r.get('/bookings/:id', auth, async (req, res) => { res.json(await mine(z.uuid().parse(req.params.id), userOf(req).id)); });

  /** Locks the location first, then the booking, in the same order as creating a booking. */
  async function lock(db: Db, id: string, userId: string) {
    const loc = (await db.query(
      `SELECT l.*, b.name FROM business_locations l JOIN businesses b ON b.id = l.business_id
       WHERE l.id = (SELECT location_id FROM bookings WHERE id = $1 AND customer_id = $2) FOR UPDATE OF l`, [id, userId])).rows[0];
    if (!loc) throw notFound('Booking');
    return { loc, booking: (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0] };
  }
  const tooLate = (what: string) => new ApiError(409, 'CHANGE_NOT_ALLOWED', `This booking can't be ${what} in the app. Please call the car wash.`);

  r.post('/bookings/:id/cancel', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id), userId = userOf(req).id, now = deps.now();
    const sms = await inTransaction(deps.pool, async (db) => {
      const { loc, booking } = await lock(db, id, userId);
      if (booking.status === 'cancelled') return null;
      if (!mayChange(booking.status, booking.starts_at, loc.cancel_cutoff_minutes, now)) throw tooLate('cancelled');
      await db.query(`UPDATE bookings SET status = 'cancelled', cancel_reason = 'customer' WHERE id = $1`, [id]);
      await addEvent(db, { bookingId: id, from: booking.status, to: 'cancelled', actor: userId, role: 'customer', at: now });
      return notify(db, userId, id, 'Booking cancelled', `You cancelled booking ${booking.reference} at ${loc.name}.`);
    });
    await deliver(deps, sms);
    res.json(await mine(id, userId));
  });

  r.get('/bookings/:id/slots', auth, async (req, res) => {
    const { date } = z.object({ date: z.iso.date() }).parse(req.query);
    const b = (await deps.pool.query(
      `SELECT k.starts_at, k.ends_at, l.* , k.id AS booking_id FROM bookings k JOIN business_locations l ON l.id = k.location_id
       WHERE k.id = $1 AND k.customer_id = $2`, [z.uuid().parse(req.params.id), userOf(req).id])).rows[0];
    if (!b) throw notFound('Booking');
    res.json({ date, slots: await daySlots(deps.pool, b, date, (b.ends_at - b.starts_at) / MINUTE, deps.now(), b.booking_id) });
  });

  r.post('/bookings/:id/reschedule', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id), userId = userOf(req).id, now = deps.now();
    const { startsAt } = z.object({ startsAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)) }).parse(req.body);
    const sms = await inTransaction(deps.pool, async (db) => {
      const { loc, booking } = await lock(db, id, userId);
      if (!mayChange(booking.status, booking.starts_at, loc.reschedule_cutoff_minutes, now)) throw tooLate('moved');
      const length = booking.ends_at.getTime() - booking.starts_at.getTime();
      await assertSlot(db, loc, startsAt, length / MINUTE, now, id);
      const endsAt = new Date(startsAt.getTime() + length);
      const bay = await findFreeBay(db, loc.id, startsAt, endsAt, id);
      if (!bay) throw slotTaken();
      const status: Status = loc.confirmation_mode === 'instant' ? 'confirmed' : 'pending_confirmation';
      await db.query('UPDATE bookings SET starts_at=$2, ends_at=$3, bay_id=$4, status=$5 WHERE id=$1', [id, startsAt, endsAt, bay, status]);
      await addEvent(db, { bookingId: id, type: 'rescheduled', from: booking.status, to: status, actor: userId, role: 'customer',
        details: { from: booking.starts_at, to: startsAt }, at: now });
      return notify(db, userId, id, 'Booking moved', status === 'confirmed'
        ? `Booking ${booking.reference} at ${loc.name} is now ${formatNairobi(startsAt)}.`
        : `Your new time for booking ${booking.reference}, ${formatNairobi(startsAt)}, is waiting for ${loc.name} to confirm.`);
    }).catch((e) => { throw isOverlap(e) ? slotTaken() : e; });
    await deliver(deps, sms);
    res.json(await mine(id, userId));
  });

  return r;
}
