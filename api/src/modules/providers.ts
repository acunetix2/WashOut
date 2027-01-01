import { Router } from 'express';
import { z } from 'zod';
import { AMENITIES, KINDS } from '../lib/catalogue.ts';
import type { Deps } from '../lib/context.ts';
import { notFound } from '../lib/errors.ts';
import { addDays, nairobiDate, nairobiInstant, weekday } from '../lib/time.ts';
import { requireUser, userOf } from './auth.ts';
import { daySlots } from './availability.ts';

/** "carpet,mats" in the address becomes a list. */
const several = <T extends readonly [string, ...string[]]>(values: T) => z.string().max(200).transform((v) => [...new Set(v.split(',').filter(Boolean))]).pipe(z.array(z.enum(values)).max(values.length)).optional();
const yes = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
const VISIBLE = `b.status = 'approved' AND l.active`;
const COLUMNS = `l.id, b.name, l.area, l.address, l.lat, l.lng, b.description, b.phone, l.amenities, l.photo_path AS "photoPath",
  ARRAY(SELECT path FROM location_photos f WHERE f.location_id = l.id ORDER BY f.sort) AS photos,
  b.last_reviewed_at AS "verifiedAt", l.slot_interval_minutes, l.booking_window_days, l.confirmation_mode AS "confirmationMode",
  l.cancel_cutoff_minutes AS "cancelCutoffMinutes", l.reschedule_cutoff_minutes AS "rescheduleCutoffMinutes",
  (SELECT round(avg(stars), 1)::float8 FROM reviews v WHERE v.location_id = l.id AND v.hidden_at IS NULL) AS rating,
  (SELECT count(*)::int FROM reviews v WHERE v.location_id = l.id AND v.hidden_at IS NULL) AS "reviewCount",
  b.loyalty_every AS "loyaltyEvery", b.loyalty_max_kes AS "loyaltyMaxKes"`;

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  service: z.enum(KINDS).optional(),
  /** Only car washes that do every one of these. */
  services: several(KINDS),
  amenities: several(AMENITIES),
  minRating: z.coerce.number().min(1).max(5).optional(),
  openNow: yes,
  maxPrice: z.coerce.number().int().positive().optional(),
  maxKm: z.coerce.number().positive().optional(),
  availableToday: yes,
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(['nearest', 'price', 'name', 'rating']).default('nearest'),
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

  async function list(f: z.infer<typeof listQuery>, favouritesOf: string | null = null) {
    const wanted = [...new Set([...(f.services ?? []), ...(f.service ? [f.service] : [])])];
    const like = f.q ? `%${f.q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const { rows } = await deps.pool.query(
      `SELECT ${COLUMNS}, p.wanted_price AS "fromPriceKes", p.wanted_minutes AS shortest, p.kinds
       FROM business_locations l JOIN businesses b ON b.id = l.business_id
       JOIN LATERAL (
         SELECT array_agg(DISTINCT s.kind) AS kinds,
           min(sp.price_kes) FILTER (WHERE cardinality($1::text[]) = 0 OR s.kind = ANY($1)) AS wanted_price, min(s.duration_minutes) FILTER (WHERE cardinality($1::text[]) = 0 OR s.kind = ANY($1)) AS wanted_minutes
         FROM services s JOIN service_prices sp ON sp.service_id = s.id AND sp.location_id = l.id
         WHERE s.active
       ) p ON p.kinds @> $1::text[]
       WHERE ${VISIBLE} AND ($2::int IS NULL OR p.wanted_price <= $2) AND ($3::text IS NULL OR l.area = $3)
         AND ($4::text IS NULL OR b.name ILIKE $4 OR l.area ILIKE $4 OR EXISTS (
           SELECT 1 FROM services s WHERE s.business_id = b.id AND s.active AND s.name ILIKE $4))
         AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM favourites v WHERE v.user_id = $5 AND v.location_id = l.id))
         AND l.amenities @> $6::text[]
       ORDER BY b.name`, [wanted, f.maxPrice ?? null, f.area ?? null, like, favouritesOf, f.amenities ?? []]);
    const at = f.lat !== undefined && f.lng !== undefined ? { lat: f.lat, lng: f.lng } : undefined;
    let items = await Promise.all(rows.map(async (row) => {
      const { shortest, ...rest } = row;
      const available = f.availableToday
        ? (await daySlots(deps.pool, row, nairobiDate(deps.now()), shortest, deps.now())).some((s) => s.available) : true;
      return { item: await present(rest, at), available };
    })).then((all) => all.filter((x) => x.available).map((x) => x.item as any));
    if (at && f.maxKm) items = items.filter((i) => i.distanceKm <= f.maxKm!);
    if (f.openNow) items = items.filter((i) => i.openNow);
    if (f.minRating) items = items.filter((i) => i.rating !== null && i.rating >= f.minRating!);
    if (f.sort === 'price') items.sort((a, b) => a.fromPriceKes - b.fromPriceKes);
    // The same score counts for more when more people gave it.
    else if (f.sort === 'rating') items.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviewCount - a.reviewCount);
    else if (f.sort === 'nearest' && at) items.sort((a, b) => a.distanceKm - b.distanceKm);
    return items;
  }
  r.get('/providers', async (req, res) => { res.json({ items: await list(listQuery.parse(req.query)) }); });
  r.get('/favourites', requireUser(deps), async (req, res) => { res.json({ items: await list(listQuery.parse(req.query), userOf(req).id) }); });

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
