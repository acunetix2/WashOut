import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../lib/context.ts';
import { notFound } from '../lib/errors.ts';
import { addDays, nairobiDate, nairobiInstant, weekday } from '../lib/time.ts';
import { daySlots } from './availability.ts';

const KINDS = ['exterior', 'interior', 'full', 'detailing', 'waxing', 'polishing', 'upholstery', 'other'] as const;
const VISIBLE = `b.status = 'approved' AND l.active`;
const COLUMNS = `l.id, b.name, l.area, l.address, l.lat, l.lng, b.description, b.phone, l.photo_path AS "photoPath",
  ARRAY(SELECT path FROM location_photos f WHERE f.location_id = l.id ORDER BY f.sort) AS photos,
  b.last_reviewed_at AS "verifiedAt", l.slot_interval_minutes, l.booking_window_days, l.confirmation_mode AS "confirmationMode",
  l.cancel_cutoff_minutes AS "cancelCutoffMinutes", l.reschedule_cutoff_minutes AS "rescheduleCutoffMinutes"`;

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  service: z.enum(KINDS).optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  maxKm: z.coerce.number().positive().optional(),
  availableToday: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(['nearest', 'price', 'name']).default('nearest'),
});

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function providerRoutes(deps: Deps) {
  const r = Router();

  async function present(row: any, at?: { lat: number; lng: number }) {
    const now = deps.now();
    const date = nairobiDate(now);
    const hours = (await deps.pool.query('SELECT weekday, opens, closes FROM location_hours WHERE location_id = $1 ORDER BY weekday', [row.id])).rows
      .map((h) => ({ weekday: h.weekday as number, opens: h.opens.slice(0, 5) as string, closes: h.closes.slice(0, 5) as string }));
    const today = hours.find((h) => h.weekday === weekday(date));
    const { photoPath, photos, slot_interval_minutes, booking_window_days, ...rest } = row;
    return {
      ...rest,
      photoUrl: photoPath ? deps.storage.url(photoPath) : null,
      photoUrls: photos.map((p: string) => deps.storage.url(p)),
      bookingWindowDays: booking_window_days,
      distanceKm: at ? Math.round(distanceKm(at.lat, at.lng, row.lat, row.lng) * 10) / 10 : null,
      openNow: Boolean(today && now >= nairobiInstant(date, today.opens) && now < nairobiInstant(date, today.closes)),
      todayHours: today ? { opens: today.opens, closes: today.closes } : null,
      hours,
    };
  }

  r.get('/providers', async (req, res) => {
    const f = listQuery.parse(req.query);
    const like = f.q ? `%${f.q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const { rows } = await deps.pool.query(
      `SELECT ${COLUMNS}, p.min_price AS "fromPriceKes", p.shortest, p.kinds
       FROM business_locations l JOIN businesses b ON b.id = l.business_id
       JOIN LATERAL (
         SELECT min(sp.price_kes) AS min_price, min(s.duration_minutes) AS shortest, array_agg(DISTINCT s.kind) AS kinds
         FROM services s JOIN service_prices sp ON sp.service_id = s.id AND sp.location_id = l.id
         WHERE s.active AND ($1::text IS NULL OR s.kind = $1)
       ) p ON p.min_price IS NOT NULL
       WHERE ${VISIBLE} AND ($2::int IS NULL OR p.min_price <= $2) AND ($3::text IS NULL OR l.area = $3)
         AND ($4::text IS NULL OR b.name ILIKE $4 OR l.area ILIKE $4 OR EXISTS (
           SELECT 1 FROM services s WHERE s.business_id = b.id AND s.active AND s.name ILIKE $4))
       ORDER BY b.name`, [f.service ?? null, f.maxPrice ?? null, f.area ?? null, like]);
    const at = f.lat !== undefined && f.lng !== undefined ? { lat: f.lat, lng: f.lng } : undefined;
    let items = await Promise.all(rows.map(async (row) => {
      const { shortest, ...rest } = row;
      const available = f.availableToday
        ? (await daySlots(deps.pool, row, nairobiDate(deps.now()), shortest, deps.now())).some((s) => s.available) : true;
      return { item: await present(rest, at), available };
    })).then((all) => all.filter((x) => x.available).map((x) => x.item as any));
    if (at && f.maxKm) items = items.filter((i) => i.distanceKm <= f.maxKm!);
    if (f.sort === 'price') items.sort((a, b) => a.fromPriceKes - b.fromPriceKes);
    else if (f.sort === 'nearest' && at) items.sort((a, b) => a.distanceKm - b.distanceKm);
    res.json({ items });
  });

  r.get('/areas', async (_req, res) => {
    const { rows } = await deps.pool.query(
      `SELECT DISTINCT l.area FROM business_locations l JOIN businesses b ON b.id = l.business_id WHERE ${VISIBLE} ORDER BY l.area`);
    res.json({ items: rows.map((x) => x.area) });
  });

  const one = async (id: string) => {
    const { rows } = await deps.pool.query(
      `SELECT ${COLUMNS}, b.id AS business_id FROM business_locations l JOIN businesses b ON b.id = l.business_id WHERE l.id = $1 AND ${VISIBLE}`, [id]);
    if (!rows[0]) throw notFound('Car wash');
    return rows[0];
  };

  r.get('/providers/:id', async (req, res) => {
    const q = z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() }).parse(req.query);
    const { business_id, ...row } = await one(z.uuid().parse(req.params.id));
    const services = (await deps.pool.query(
      `SELECT s.id, s.kind, s.name, s.inclusions, s.duration_minutes AS "durationMinutes",
         json_agg(json_build_object('categoryId', p.category_id, 'priceKes', p.price_kes)) AS prices
       FROM services s JOIN service_prices p ON p.service_id = s.id AND p.location_id = $2
       WHERE s.business_id = $1 AND s.active GROUP BY s.id ORDER BY s.sort, s.name`, [business_id, row.id])).rows;
    const at = q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : undefined;
    res.json({ ...(await present(row, at)), services });
  });

  r.get('/providers/:id/slots', async (req, res) => {
    const today = nairobiDate(deps.now());
    const q = z.object({
      date: z.iso.date().default(today),
      serviceIds: z.string().max(800).transform((v) => v.split(',')).pipe(z.array(z.uuid()).min(1).max(10)),
    }).parse(req.query);
    const row = await one(z.uuid().parse(req.params.id));
    const { rows } = await deps.pool.query(
      'SELECT duration_minutes FROM services WHERE id = ANY($1) AND business_id = $2 AND active', [q.serviceIds, row.business_id]);
    if (rows.length !== new Set(q.serviceIds).size) throw notFound('Service');
    const duration = rows.reduce((n, s) => n + s.duration_minutes, 0);
    res.json({
      date: q.date, durationMinutes: duration, lastDate: addDays(today, row.booking_window_days),
      slots: await daySlots(deps.pool, row, q.date, duration, deps.now()),
    });
  });
  return r;
}
