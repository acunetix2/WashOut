import type { Db } from '../lib/context.ts';
import { MINUTE, addDays, nairobiDate, nairobiInstant, weekday } from '../lib/time.ts';

/** Statuses that hold a bay. Must match the bookings_no_bay_overlap constraint. */
export const HOLDS_BAY = ['pending_confirmation', 'confirmed', 'vehicle_received', 'waiting', 'washing', 'quality_inspection'];

export interface BookingRules { id: string; slot_interval_minutes: number; booking_window_days: number }
export interface Slot { startsAt: Date; available: boolean }

/** Every future start time on a Nairobi date that fits inside opening hours, with whether a bay is free. */
export async function daySlots(db: Db, loc: BookingRules, date: string, durationMinutes: number, now: Date, ignoreBookingId?: string): Promise<Slot[]> {
  const today = nairobiDate(now);
  if (date < today || date > addDays(today, loc.booking_window_days)) return [];
  const hours = (await db.query('SELECT opens, closes FROM location_hours WHERE location_id = $1 AND weekday = $2', [loc.id, weekday(date)])).rows[0];
  if (!hours) return [];
  const opens = nairobiInstant(date, hours.opens).getTime();
  const closes = nairobiInstant(date, hours.closes).getTime();
  const bays = (await db.query('SELECT id FROM wash_bays WHERE location_id = $1 AND active', [loc.id])).rows.map((b) => b.id as string);
  const busy = (await db.query(
    `SELECT bay_id, starts_at, ends_at FROM bookings WHERE location_id = $1 AND status = ANY($2)
       AND starts_at < $4 AND ends_at > $3 AND id IS DISTINCT FROM $5`,
    [loc.id, HOLDS_BAY, new Date(opens), new Date(closes), ignoreBookingId ?? null])).rows;
  const slots: Slot[] = [];
  for (let t = opens; t + durationMinutes * MINUTE <= closes; t += loc.slot_interval_minutes * MINUTE) {
    if (t <= now.getTime()) continue;
    const end = t + durationMinutes * MINUTE;
    const free = bays.some((bay) => !busy.some((b) => b.bay_id === bay && b.starts_at.getTime() < end && b.ends_at.getTime() > t));
    slots.push({ startsAt: new Date(t), available: free });
  }
  return slots;
}

/** Call only while holding the location row lock. */
export async function findFreeBay(db: Db, locationId: string, startsAt: Date, endsAt: Date, ignoreBookingId?: string): Promise<string | null> {
  const { rows } = await db.query(
    `SELECT b.id FROM wash_bays b WHERE b.location_id = $1 AND b.active AND NOT EXISTS (
       SELECT 1 FROM bookings k WHERE k.bay_id = b.id AND k.status = ANY($2) AND k.starts_at < $4 AND k.ends_at > $3
         AND k.id IS DISTINCT FROM $5)
     ORDER BY b.name LIMIT 1`, [locationId, HOLDS_BAY, startsAt, endsAt, ignoreBookingId ?? null]);
  return rows[0]?.id ?? null;
}
