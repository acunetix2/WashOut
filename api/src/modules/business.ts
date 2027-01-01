import { Router } from 'express';
import { z } from 'zod';
import { AMENITIES, KINDS } from '../lib/catalogue.ts';
import { audit } from '../lib/audit.ts';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { dropPictures, pictureBody, pictureOf, savePicture } from '../lib/pictures.ts';
import { phoneSchema } from '../lib/phone.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { settings } from '../lib/settings.ts';
import { nairobiDate } from '../lib/time.ts';
import { requirePhone, requireUser, userOf } from './auth.ts';
import { HOLDS_BAY } from './availability.ts';
import { abilities, member, type Role } from './staff.ts';

const MAX_PHOTOS = 8;
const text = (label: string, max: number) => z.string().trim().min(2, `Enter ${label}.`).max(max);
const id = (v: unknown) => z.uuid().parse(v);
const details = z.object({
  name: text('the business name', 80), contactName: text('the contact person', 80), phone: phoneSchema,
  email: z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.')).nullish(),
  description: z.string().trim().max(500).nullish(), registrationNumber: z.string().trim().max(40).nullish(),
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.');
const location = z.object({
  name: text('a name for this location', 80), area: text('the area', 60), address: text('the address', 160),
  // Kenya's bounds catch swapped or mistyped coordinates.
  lat: z.number().min(-4.9, 'That place is not in Kenya.').max(5.1, 'That place is not in Kenya.'),
  lng: z.number().min(33.8, 'That place is not in Kenya.').max(42, 'That place is not in Kenya.'),
});
const rules = z.object({
  confirmationMode: z.enum(['instant', 'manual']), slotIntervalMinutes: z.number().int().min(5).max(240), bookingWindowDays: z.number().int().min(1).max(90),
  cancelCutoffMinutes: z.number().int().min(0).max(10_080).nullable(), rescheduleCutoffMinutes: z.number().int().min(0).max(10_080).nullable(), active: z.boolean(),
  amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length).transform((a) => [...new Set(a)]).optional(),
});
const hours = z.array(z.object({ weekday: z.number().int().min(0).max(6), opens: time, closes: time })
  .refine((h) => h.closes > h.opens, 'Closing time must be after opening time.')).max(7)
  .refine((all) => new Set(all.map((h) => h.weekday)).size === all.length, 'Each day can appear once.');
const service = z.object({
  kind: z.enum(KINDS),
  name: text('the service name', 60), inclusions: text("what's included", 200),
  durationMinutes: z.number().int().min(5, 'Use at least 5 minutes.').max(720), active: z.boolean().default(true),
  prices: z.array(z.object({ locationId: z.uuid(), categoryId: z.uuid(), priceKes: z.number().int().min(1, 'Enter a price.').max(1_000_000) })).max(300),
});

/** Everything a business has set up, and what is still missing. Its team and the WashOut admin pages both read this. */
export async function businessSetup(deps: Deps, businessId: string) {
  const q = async (sql: string) => (await deps.pool.query(sql, [businessId])).rows;
  const [[b], locations, services] = await Promise.all([
    q(`SELECT id, name, contact_name AS "contactName", phone, email, description, registration_number AS "registrationNumber", status,
         review_note AS "reviewNote", last_reviewed_at AS "lastReviewedAt", submitted_at AS "submittedAt", created_at AS "createdAt",
         CASE WHEN loyalty_every IS NOT NULL THEN json_build_object('every', loyalty_every, 'maxKes', loyalty_max_kes) END AS loyalty FROM businesses WHERE id = $1`),
    q(`SELECT l.id, l.name, l.area, l.address, l.lat, l.lng, l.active, l.amenities, l.photo_path AS "photoPath", l.confirmation_mode AS "confirmationMode",
         l.slot_interval_minutes AS "slotIntervalMinutes", l.booking_window_days AS "bookingWindowDays",
         l.cancel_cutoff_minutes AS "cancelCutoffMinutes", l.reschedule_cutoff_minutes AS "rescheduleCutoffMinutes",
         coalesce((SELECT json_agg(json_build_object('weekday', weekday, 'opens', to_char(opens,'HH24:MI'), 'closes', to_char(closes,'HH24:MI')) ORDER BY weekday)
           FROM location_hours WHERE location_id = l.id), '[]') AS hours,
         coalesce((SELECT json_agg(json_build_object('id', id, 'name', name, 'active', active) ORDER BY name) FROM wash_bays WHERE location_id = l.id), '[]') AS bays,
         coalesce((SELECT json_agg(json_build_object('id', id, 'path', path) ORDER BY sort) FROM location_photos WHERE location_id = l.id), '[]') AS photos
       FROM business_locations l WHERE l.business_id = $1 ORDER BY l.name`),
    q(`SELECT s.id, s.kind, s.name, s.inclusions, s.duration_minutes AS "durationMinutes", s.active,
         coalesce((SELECT json_agg(json_build_object('locationId', location_id, 'categoryId', category_id, 'priceKes', price_kes)) FROM service_prices WHERE service_id = s.id), '[]') AS prices
       FROM services s WHERE s.business_id = $1 ORDER BY s.sort, s.name`),
  ]);
  const missing = [
    !locations.length && 'location', locations.some((l) => l.active && !l.hours.length) && 'hours',
    locations.some((l) => l.active && !l.bays.some((x: any) => x.active)) && 'bays', locations.some((l) => l.active && !l.photoPath) && 'photo',
    !services.some((s) => s.active && s.prices.length) && 'services',
  ].filter(Boolean);
  return {
    ...b, missing, services,
    locations: locations.map(({ photoPath, photos, ...l }) => ({ ...l, photoUrl: photoPath ? deps.storage.url(photoPath) : null, photos: photos.map((p: { id: string; path: string }) => ({ id: p.id, url: deps.storage.url(p.path) })) })),
  };
}

export function businessRoutes(deps: Deps) {
  const r = Router();
  const auth = requireUser(deps);

  const setup = async (businessId: string, role: Role) => ({ ...(await businessSetup(deps, businessId)), role, can: abilities(role) });

  r.get('/business/me', auth, async (req, res) => {
    const u = userOf(req);
    const businesses = (await deps.pool.query(
      `SELECT b.id, b.name, b.status, m.role FROM business_staff m JOIN businesses b ON b.id = m.business_id
       WHERE m.user_id = $1 AND m.status = 'active' ORDER BY b.created_at`, [u.id])).rows;
    const invites = u.phone ? (await deps.pool.query(
      `SELECT i.id, i.role, b.name FROM business_invites i JOIN businesses b ON b.id = i.business_id WHERE i.phone = $1 ORDER BY i.created_at`, [u.phone])).rows : [];
    res.json({ businesses, invites });
  });

  r.post('/business', auth, requirePhone, async (req, res) => {
    const b = details.parse(req.body), u = userOf(req);
    if (!(await settings(deps)).registrationsOpen) throw new ApiError(409, 'REGISTRATIONS_PAUSED', 'New business registrations are paused for now. Please try again later.');
    await rateLimit(deps, `business:${u.id}`, 5, 86_400);
    const made = await inTransaction(deps.pool, async (db) => {
      const { rows } = await db.query(
        `INSERT INTO businesses (name, contact_name, phone, email, description, registration_number) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [b.name, b.contactName, b.phone, b.email ?? null, b.description || null, b.registrationNumber || null]);
      await db.query(`INSERT INTO business_staff (business_id, user_id, role) VALUES ($1,$2,'owner')`, [rows[0].id, u.id]);
      await audit(db, { actor: u.id, action: 'business.created', type: 'business', id: rows[0].id });
      return rows[0].id as string;
    });
    res.status(201).json(await setup(made, 'owner'));
  });

  r.get('/business/:id', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'work');
    res.json(await setup(m.businessId, m.role));
  });
  r.put('/business/:id', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'setup'), b = details.parse(req.body);
    const before = (await deps.pool.query('SELECT name, registration_number FROM businesses WHERE id = $1', [m.businessId])).rows[0];
    if (m.status === 'approved' && (before.name !== b.name || (before.registration_number ?? '') !== (b.registrationNumber ?? ''))) {
      throw new ApiError(409, 'NAME_LOCKED', 'The name and registration number were checked by WashOut. Contact us to change them.');
    }
    await deps.pool.query('UPDATE businesses SET name=$2, contact_name=$3, phone=$4, email=$5, description=$6, registration_number=$7 WHERE id=$1',
      [m.businessId, b.name, b.contactName, b.phone, b.email ?? null, b.description || null, b.registrationNumber || null]);
    res.json(await setup(m.businessId, m.role));
  });
  /** Turning it on again starts everyone from zero. Changing the numbers keeps the stamps. */
  r.put('/business/:id/loyalty', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'money');
    const v = z.object({ every: z.number().int().min(2, 'Use 2 or more.').max(20, 'Use 20 or fewer.'), maxKes: z.number().int().min(50, 'Use KES 50 or more.').max(100_000, 'Use KES 100,000 or less.') }).nullable().parse(req.body.loyalty ?? null);
    await inTransaction(deps.pool, async (db) => {
      await db.query(`UPDATE businesses SET loyalty_since = CASE WHEN loyalty_every IS NULL AND $2::int IS NOT NULL THEN $4 ELSE loyalty_since END, loyalty_every = $2, loyalty_max_kes = $3 WHERE id = $1`, [m.businessId, v?.every ?? null, v?.maxKes ?? null, deps.now()]);
      await audit(db, { actor: userOf(req).id, action: 'business.loyalty_changed', type: 'business', id: m.businessId, details: v ?? { off: true } });
    });
    res.json(await setup(m.businessId, m.role));
  });
  r.post('/business/:id/submit', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'submit');
    const { missing } = await setup(m.businessId, m.role);
    if (missing.length) throw new ApiError(409, 'SETUP_INCOMPLETE', 'Finish every step first.', { missing });
    const ok = await deps.pool.query(
      `UPDATE businesses SET status = 'submitted', submitted_at = $2, review_note = NULL WHERE id = $1 AND status IN ('draft','info_requested','rejected')`, [m.businessId, deps.now()]);
    if (!ok.rowCount) throw new ApiError(409, 'ALREADY_SUBMITTED', 'This business was already sent for review.');
    await audit(deps.pool, { actor: userOf(req).id, action: 'business.submitted', type: 'business', id: m.businessId });
    res.json(await setup(m.businessId, m.role));
  });

  // Locations, hours, bays and photo
  r.post('/business/:id/locations', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'setup'), l = location.parse(req.body);
    await inTransaction(deps.pool, async (db) => {
      const { rows } = await db.query('INSERT INTO business_locations (business_id, name, area, address, lat, lng) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [m.businessId, l.name, l.area, l.address, l.lat, l.lng]);
      await db.query(`INSERT INTO wash_bays (location_id, name) VALUES ($1, 'Bay 1')`, [rows[0].id]);
    });
    res.status(201).json(await setup(m.businessId, m.role));
  });
  r.put('/business/locations/:id', auth, async (req, res) => {
    const m = await member(deps.pool, req, { location: id(req.params.id) }, 'setup'), l = location.extend(rules.shape).parse(req.body);
    await deps.pool.query(
      `UPDATE business_locations SET name=$2, area=$3, address=$4, lat=$5, lng=$6, confirmation_mode=$7, slot_interval_minutes=$8, booking_window_days=$9,
         cancel_cutoff_minutes=$10, reschedule_cutoff_minutes=$11, active=$12, amenities=coalesce($13, amenities) WHERE id=$1`,
      [req.params.id, l.name, l.area, l.address, l.lat, l.lng, l.confirmationMode, l.slotIntervalMinutes, l.bookingWindowDays, l.cancelCutoffMinutes, l.rescheduleCutoffMinutes, l.active, l.amenities ?? null]);
    res.json(await setup(m.businessId, m.role));
  });
  r.put('/business/locations/:id/hours', auth, async (req, res) => {
    const m = await member(deps.pool, req, { location: id(req.params.id) }, 'setup'), { days } = z.object({ days: hours }).parse(req.body);
    await inTransaction(deps.pool, async (db) => {
      await db.query('SELECT 1 FROM business_locations WHERE id = $1 FOR UPDATE', [req.params.id]);
      await db.query('DELETE FROM location_hours WHERE location_id = $1', [req.params.id]);
      for (const h of days) await db.query('INSERT INTO location_hours VALUES ($1,$2,$3,$4)', [req.params.id, h.weekday, h.opens, h.closes]);
    });
    res.json(await setup(m.businessId, m.role));
  });
  const bayName = z.string().trim().min(1, 'Enter a name for the bay.').max(30);
  const sameBay = (e: unknown) => { throw (e as { code?: string }).code === '23505' ? new ApiError(409, 'BAY_EXISTS', 'You already have a bay with that name.') : e; };
  r.post('/business/locations/:id/bays', auth, async (req, res) => {
    const m = await member(deps.pool, req, { location: id(req.params.id) }, 'setup'), { name } = z.object({ name: bayName }).parse(req.body);
    await deps.pool.query('INSERT INTO wash_bays (location_id, name) VALUES ($1,$2)', [req.params.id, name]).catch(sameBay);
    res.status(201).json(await setup(m.businessId, m.role));
  });
  r.put('/business/bays/:id', auth, async (req, res) => {
    const m = await member(deps.pool, req, { bay: id(req.params.id) }, 'setup'), b = z.object({ name: bayName, active: z.boolean() }).parse(req.body);
    await inTransaction(deps.pool, async (db) => {
      // The same lock bookings take, so a booking cannot land in a bay while it is being closed.
      await db.query('SELECT 1 FROM business_locations WHERE id = (SELECT location_id FROM wash_bays WHERE id = $1) FOR UPDATE', [req.params.id]);
      const held = (await db.query('SELECT count(*)::int AS n FROM bookings WHERE bay_id = $1 AND status = ANY($2) AND ends_at > $3', [req.params.id, HOLDS_BAY, deps.now()])).rows[0].n;
      if (!b.active && held) throw new ApiError(409, 'BAY_IN_USE', `This bay has ${held} booking${held > 1 ? 's' : ''}. Move or cancel ${held > 1 ? 'them' : 'it'} first.`, { bookings: held });
      await db.query('UPDATE wash_bays SET name=$2, active=$3 WHERE id=$1', [req.params.id, b.name, b.active]).catch(sameBay);
    });
    res.json(await setup(m.businessId, m.role));
  });

  // Photos. The first one is the cover customers see in lists.
  const changePhotos = async (location: string, work: (db: Db) => Promise<string | null>) => dropPictures(deps, [await inTransaction(deps.pool, async (db) => {
    // One change at a time for each location, so the limit and the order hold.
    await db.query('SELECT 1 FROM business_locations WHERE id = $1 FOR UPDATE', [location]);
    const gone = await work(db);
    await db.query('UPDATE business_locations SET photo_path = (SELECT path FROM location_photos WHERE location_id = $1 ORDER BY sort LIMIT 1) WHERE id = $1', [location]);
    return gone;
  })]);
  const photosOf = async (db: Db, location: string) => (await db.query('SELECT id, path, sort FROM location_photos WHERE location_id = $1 ORDER BY sort', [location])).rows as { id: string; path: string; sort: number }[];
  r.post('/business/locations/:id/photos', auth, pictureBody('5mb'), async (req, res) => {
    const location = id(req.params.id), m = await member(deps.pool, req, { location }, 'setup'), picture = pictureOf(req);
    await rateLimit(deps, `photo:${m.businessId}`, 60, 3600);
    const full = () => new ApiError(409, 'TOO_MANY_PHOTOS', `You can have ${MAX_PHOTOS} photos. Remove one first.`);
    if ((await photosOf(deps.pool, location)).length >= MAX_PHOTOS) throw full();
    const key = await savePicture(deps, `locations/${location}`, picture);
    await changePhotos(location, async (db) => {
      const all = await photosOf(db, location);
      if (all.length >= MAX_PHOTOS) throw full();
      await db.query('INSERT INTO location_photos (location_id, path, sort) VALUES ($1, $2, $3)', [location, key, (all.at(-1)?.sort ?? 0) + 1]);
      return null;
    }).catch(async (e) => { await dropPictures(deps, [key]); throw e; });
    res.status(201).json(await setup(m.businessId, m.role));
  });
  r.post('/business/locations/:id/photos/:photo/cover', auth, async (req, res) => {
    const location = id(req.params.id), photo = id(req.params.photo), m = await member(deps.pool, req, { location }, 'setup');
    await changePhotos(location, async (db) => {
      const all = await photosOf(db, location);
      if (!all.some((p) => p.id === photo)) throw notFound('Photo');
      await db.query('UPDATE location_photos SET sort = $2 WHERE id = $1', [photo, all[0]!.sort - 1]);
      return null;
    });
    res.json(await setup(m.businessId, m.role));
  });
  r.delete('/business/locations/:id/photos/:photo', auth, async (req, res) => {
    const location = id(req.params.id), photo = id(req.params.photo), m = await member(deps.pool, req, { location }, 'setup');
    await changePhotos(location, async (db) => {
      const all = await photosOf(db, location), gone = all.find((p) => p.id === photo);
      if (!gone) throw notFound('Photo');
      if (all.length === 1) throw new ApiError(409, 'LAST_PHOTO', 'Customers need at least one photo. Add another before removing this one.');
      await db.query('DELETE FROM location_photos WHERE id = $1', [photo]);
      return gone.path;
    });
    res.json(await setup(m.businessId, m.role));
  });

  // Services and prices
  async function saveService(db: Db, businessId: string, serviceId: string | null, s: z.infer<typeof service>) {
    const own = (await db.query('SELECT id FROM business_locations WHERE business_id = $1', [businessId])).rows.map((x) => x.id);
    if (s.prices.some((p) => !own.includes(p.locationId))) throw notFound('Location');
    const values = [businessId, s.kind, s.name, s.inclusions, s.durationMinutes, s.active];
    const sid = serviceId
      ? (await db.query('UPDATE services SET kind=$2, name=$3, inclusions=$4, duration_minutes=$5, active=$6 WHERE business_id=$1 AND id=$7 RETURNING id', [...values, serviceId])).rows[0].id
      : (await db.query('INSERT INTO services (business_id, kind, name, inclusions, duration_minutes, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', values)).rows[0].id;
    await db.query('DELETE FROM service_prices WHERE service_id = $1', [sid]);
    for (const p of s.prices) {
      await db.query('INSERT INTO service_prices (service_id, location_id, category_id, price_kes) VALUES ($1,$2,$3,$4)', [sid, p.locationId, p.categoryId, p.priceKes])
        .catch((e) => { throw ['23503', '23505'].includes(e.code) ? new ApiError(400, 'INVALID_INPUT', 'Check the prices.') : e; });
    }
  }
  r.post('/business/:id/services', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'setup'), s = service.parse(req.body);
    await inTransaction(deps.pool, (db) => saveService(db, m.businessId, null, s));
    res.status(201).json(await setup(m.businessId, m.role));
  });
  r.put('/business/services/:id', auth, async (req, res) => {
    const sid = id(req.params.id), m = await member(deps.pool, req, { service: sid }, 'setup'), s = service.parse(req.body);
    await inTransaction(deps.pool, (db) => saveService(db, m.businessId, sid, s));
    res.json(await setup(m.businessId, m.role));
  });

  // Team
  const inviteRole = z.enum(['manager', 'front_desk', 'supervisor', 'wash_bay']);
  /** Managers run the floor team. Only the owner decides who the managers are. */
  const mayManage = (actor: Role, ...roles: string[]) => {
    if (roles.includes('owner') || (actor === 'manager' && roles.includes('manager'))) throw new ApiError(403, 'NOT_ALLOWED', 'Only the owner can change this person.');
  };
  const team = async (businessId: string) => ({
    staff: (await deps.pool.query(
      `SELECT m.id, m.role, m.user_id AS "userId", u.phone, coalesce(p.full_name, nullif(u.name, ''), u.phone) AS name FROM business_staff m JOIN users u ON u.id = m.user_id
       LEFT JOIN customer_profiles p ON p.user_id = u.id WHERE m.business_id = $1 AND m.status = 'active' ORDER BY m.role = 'owner' DESC, name`, [businessId])).rows,
    invites: (await deps.pool.query('SELECT id, phone, role, created_at AS "createdAt" FROM business_invites WHERE business_id = $1 ORDER BY created_at', [businessId])).rows,
  });
  r.get('/business/:id/team', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'assign'), t = await team(m.businessId);
    res.json(abilities(m.role).includes('team') ? t : { staff: t.staff.map(({ phone, ...s }) => ({ ...s, name: s.name === phone ? 'Staff member' : s.name })), invites: [] });
  });
  r.post('/business/:id/team', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'team');
    const b = z.object({ phone: phoneSchema, role: inviteRole }).parse(req.body);
    mayManage(m.role, b.role);
    await rateLimit(deps, `invite:${m.businessId}`, 30, 86_400);
    if ((await deps.pool.query(`SELECT 1 FROM business_staff s JOIN users u ON u.id = s.user_id WHERE s.business_id = $1 AND u.phone = $2 AND s.status = 'active'`, [m.businessId, b.phone])).rowCount) {
      throw new ApiError(409, 'ALREADY_STAFF', 'This person is already on your team.');
    }
    await deps.pool.query(`INSERT INTO business_invites (business_id, phone, role, invited_by) VALUES ($1,$2,$3,$4) ON CONFLICT (business_id, phone) DO UPDATE SET role = EXCLUDED.role`,
      [m.businessId, b.phone, b.role, userOf(req).id]);
    await audit(deps.pool, { actor: userOf(req).id, action: 'staff.invited', type: 'business', id: m.businessId, details: { role: b.role } });
    const name = (await deps.pool.query('SELECT name FROM businesses WHERE id = $1', [m.businessId])).rows[0].name;
    const smsSent = await deps.sms(b.phone, `WashOut: ${name} invited you to join their team. Sign in to WashOut Business with this phone number to accept.`).then(() => true, () => false);
    res.status(201).json({ ...(await team(m.businessId)), smsSent });
  });
  r.delete('/business/invites/:id', auth, async (req, res) => {
    const inv = (await deps.pool.query('SELECT business_id, role FROM business_invites WHERE id = $1', [id(req.params.id)])).rows[0];
    if (!inv) throw notFound('Invite');
    const m = await member(deps.pool, req, { business: inv.business_id }, 'team');
    mayManage(m.role, inv.role);
    await deps.pool.query('DELETE FROM business_invites WHERE id = $1', [req.params.id]);
    res.json(await team(m.businessId));
  });
  r.post('/business/invites/:id/answer', auth, requirePhone, async (req, res) => {
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body), u = userOf(req);
    await inTransaction(deps.pool, async (db) => {
      const inv = (await db.query('DELETE FROM business_invites WHERE id = $1 AND phone = $2 RETURNING business_id, role', [id(req.params.id), u.phone])).rows[0];
      if (!inv) throw notFound('Invite');
      if (!accept) return;
      await db.query(`INSERT INTO business_staff (business_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT (business_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'`,
        [inv.business_id, u.id, inv.role]);
      await audit(db, { actor: u.id, action: 'staff.joined', type: 'business', id: inv.business_id, details: { role: inv.role } });
    });
    res.status(204).end();
  });
  r.put('/business/:id/team/:staffId', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'team');
    const b = z.object({ role: inviteRole.optional(), remove: z.literal(true).optional() }).parse(req.body);
    const s = (await deps.pool.query(`SELECT role FROM business_staff WHERE id = $1 AND business_id = $2 AND status = 'active'`, [id(req.params.staffId), m.businessId])).rows[0];
    if (!s) throw notFound('Staff member');
    mayManage(m.role, s.role, b.role ?? s.role);
    await deps.pool.query(`UPDATE business_staff SET role = coalesce($2, role), status = CASE WHEN $3 THEN 'removed' ELSE status END WHERE id = $1`, [req.params.staffId, b.role ?? null, !!b.remove]);
    await audit(deps.pool, { actor: userOf(req).id, action: b.remove ? 'staff.removed' : 'staff.role_changed', type: 'staff', id: String(req.params.staffId), details: { from: s.role, to: b.role } });
    res.json(await team(m.businessId));
  });

  // Reports. Release 1 takes no payments, so this is the listed value of finished washes, not money received.
  r.get('/business/:id/reports', auth, async (req, res) => {
    const m = await member(deps.pool, req, { business: id(req.params.id) }, 'reports');
    const today = nairobiDate(deps.now());
    const q = z.object({ from: z.iso.date().default(today), to: z.iso.date().default(today), locationId: z.uuid().optional() }).parse(req.query);
    if (q.to < q.from || Date.parse(q.to) - Date.parse(q.from) > 92 * 86_400_000) throw new ApiError(400, 'INVALID_INPUT', 'Choose up to three months.');
    const args = [m.businessId, q.from, q.to, q.locationId ?? null];
    const base = `WITH k AS (SELECT k.*, (k.starts_at AT TIME ZONE 'Africa/Nairobi')::date AS day, k.status IN ('completed','ready_for_collection','collected') AS done
      FROM bookings k JOIN business_locations l ON l.id = k.location_id
      WHERE l.business_id = $1 AND (k.starts_at AT TIME ZONE 'Africa/Nairobi')::date BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR l.id = $4))`;
    const [totals, days, services, times, repeat, hours] = await Promise.all([
      deps.pool.query(`${base} SELECT count(*) FILTER (WHERE source='app')::int AS "appBookings", count(*) FILTER (WHERE source='walk_in')::int AS "walkIns",
        count(*) FILTER (WHERE done)::int AS completed, count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
        count(*) FILTER (WHERE status IN ('vehicle_received','waiting','washing','quality_inspection','completed','ready_for_collection'))::int AS "onSite",
        coalesce(sum(total_kes) FILTER (WHERE done),0)::int AS "valueKes" FROM k`, args),
      deps.pool.query(`${base} SELECT to_char(d,'YYYY-MM-DD') AS date, count(k.id) FILTER (WHERE k.done)::int AS completed, coalesce(sum(k.total_kes) FILTER (WHERE k.done),0)::int AS "valueKes"
        FROM generate_series($2::date,$3::date,'1 day') d LEFT JOIN k ON k.day = d::date GROUP BY d ORDER BY d`, args),
      deps.pool.query(`${base} SELECT s.name, count(*)::int AS count, sum(s.price_kes)::int AS "valueKes" FROM k JOIN booking_services s ON s.booking_id = k.id WHERE k.done GROUP BY s.name ORDER BY 2 DESC, 3 DESC LIMIT 20`, args),
      deps.pool.query(`${base} SELECT round(avg(extract(epoch FROM e2.at - e1.at))/60)::int AS minutes FROM k
        JOIN LATERAL (SELECT min(created_at) AS at FROM booking_events WHERE booking_id = k.id AND to_status = 'washing') e1 ON e1.at IS NOT NULL
        JOIN LATERAL (SELECT max(created_at) AS at FROM booking_events WHERE booking_id = k.id AND to_status = 'completed') e2 ON e2.at IS NOT NULL WHERE k.done`, args),
      deps.pool.query(`${base} SELECT count(*)::int AS customers, count(*) FILTER (WHERE n > 1)::int AS returning FROM (SELECT customer_id, count(*) AS n FROM k WHERE done AND customer_id IS NOT NULL GROUP BY 1) c`, args),
      deps.pool.query(`${base} SELECT extract(dow FROM t)::int AS weekday, extract(hour FROM t)::int AS hour, count(*)::int AS count FROM (SELECT starts_at AT TIME ZONE 'Africa/Nairobi' AS t FROM k WHERE status <> 'cancelled') x GROUP BY 1, 2 ORDER BY 1, 2`, args),
    ]);
    res.json({ from: q.from, to: q.to, ...totals.rows[0], averageWashMinutes: times.rows[0].minutes, ...repeat.rows[0], days: days.rows, services: services.rows, hours: hours.rows });
  });
  return r;
}

/** Looks at the file itself; the name and type a browser sends can be wrong. */
