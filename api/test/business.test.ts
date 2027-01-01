import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, rm } from 'node:fs/promises';
import { after, test } from 'node:test';
import { localMedia } from '../src/lib/storage.ts';
import { MON_8, MON_9, at, startApi } from './helper.ts';

const api = await startApi();
const { call } = api;
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
const upload = async (location: string, body: Buffer, token: string) => (await fetch(`${api.origin}/v1/business/locations/${location}/photos`, {
  method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${token}` }, body: new Uint8Array(body) }));
const plate = (n: number) => `KDM ${100 + n}B`;
const walkIn = (loc: string, service: string, token: string, extra: object = {}) => call('POST', `/v1/business/locations/${loc}/walk-ins`,
  { categoryId: api.saloon, serviceIds: [service], registration: 'KDM 100B', vehicleLabel: 'Mazda Demio', requestKey: randomUUID(), ...extra }, token);

test('a business registers, completes setup, is reviewed and becomes bookable', async () => {
  const owner = await api.signIn(), t = owner.token;
  const made = await call('POST', '/v1/business', { name: 'Lavington Shine', contactName: 'Peter', phone: '0712000999' }, t);
  assert.deepEqual([made.status, made.body.status, made.body.role], [201, 'draft', 'owner']);
  const id = made.body.id as string;
  assert.equal((await call('POST', `/v1/business/${id}/submit`, {}, t)).body.error.code, 'SETUP_INCOMPLETE');
  const place = { name: 'Lavington', area: 'Lavington', address: 'James Gichuru Road', lat: -1.28, lng: 36.77 };
  assert.equal((await call('POST', `/v1/business/${id}/locations`, { ...place, lat: 36.77, lng: -1.28 }, t)).status, 400, 'swapped coordinates are refused');
  const loc = (await call('POST', `/v1/business/${id}/locations`, place, t)).body.locations[0].id as string;
  assert.equal((await call('PUT', `/v1/business/locations/${loc}/hours`, { days: [{ weekday: 1, opens: '18:00', closes: '08:00' }] }, t)).status, 400);
  await call('PUT', `/v1/business/locations/${loc}/hours`, { days: [1, 2, 3].map((weekday) => ({ weekday, opens: '08:00', closes: '18:00' })) }, t);
  assert.equal((await upload(loc, Buffer.from('<script>'.repeat(40)), t)).status, 400, 'only real pictures are kept');
  const photo = await (await upload(loc, JPG, t)).json() as any;
  after(() => rm(`${localMedia}locations/${loc}`, { recursive: true, force: true }));
  assert.equal(photo.locations[0].photos.length, 1);
  assert.match(photo.locations[0].photoUrl, /^\/media\/locations\/[\w-]+\/[\w-]+\.jpg$/);
  const ready = await call('POST', `/v1/business/${id}/services`, { kind: 'exterior', name: 'Exterior wash', inclusions: 'Foam and rinse', durationMinutes: 60, prices: [{ locationId: loc, categoryId: api.saloon, priceKes: 400 }] }, t);
  assert.deepEqual(ready.body.missing, []);
  const customer = await api.customer();
  assert.equal((await call('GET', `/v1/providers/${loc}`)).status, 404, 'hidden until approved');
  assert.equal((await call('POST', `/v1/business/${id}/submit`, {}, t)).body.status, 'submitted');
  assert.equal((await call('POST', `/v1/business/${id}/submit`, {}, t)).status, 409);

  const admin = await api.signIn(), review = (decision: string, note?: string, token = admin.token) => call('POST', `/v1/admin/businesses/${id}/review`, { decision, note }, token);
  assert.equal((await review('approved')).status, 404, 'only platform admins review');
  for (const path of ['', `/${id}`]) assert.equal((await call('GET', `/v1/admin/businesses${path}`, undefined, t)).status, 404, 'a business owner cannot open the admin pages');
  assert.equal((await call('GET', '/v1/me', undefined, admin.token)).body.admin, false);
  await api.pool.query(`UPDATE users SET platform_role = 'admin' WHERE id = $1`, [admin.id]);
  assert.equal((await call('GET', '/v1/me', undefined, admin.token)).body.admin, true);
  const waiting = (await call('GET', '/v1/admin/businesses', undefined, admin.token)).body;
  assert.deepEqual([waiting.items.map((x: any) => x.id), waiting.counts.submitted], [[id], 1]);
  const seen = (await call('GET', `/v1/admin/businesses/${id}`, undefined, admin.token)).body;
  assert.deepEqual([seen.locations.length, seen.services.length, seen.missing, seen.owner.phone, seen.history.map((h: any) => h.action)], [1, 1, [], owner.phone, ['submitted', 'created']]);
  assert.equal((await call('GET', `/v1/admin/businesses/${randomUUID()}`, undefined, admin.token)).status, 404);
  assert.equal((await review('info_requested')).body.error.code, 'NOTE_REQUIRED');
  await review('info_requested', 'Add a clearer photo');
  assert.equal((await call('GET', `/v1/business/${id}`, undefined, t)).body.reviewNote, 'Add a clearer photo');
  await call('POST', `/v1/business/${id}/submit`, {}, t);
  const approved = await review('approved');
  assert.deepEqual([approved.status, approved.body.status, approved.body.smsSent, approved.body.history[0].action], [200, 'approved', true, 'approved']);
  const booked = await api.book(customer, { id: loc, exterior: ready.body.services[0].id }, MON_9, { expectedTotalKes: 400 });
  assert.equal(booked.body.status, 'confirmed');
  assert.equal((await call('PUT', `/v1/business/${id}`, { name: 'Another name', contactName: 'Peter', phone: '0712000999' }, t)).body.error.code, 'NAME_LOCKED');
  assert.equal((await api.one(`SELECT count(*)::int AS n FROM audit_logs WHERE target_id = $1`, [id])).n, 5);
});

test('every business route refuses strangers, and roles are limited', async () => {
  const p = await api.addProvider({ bays: 2 }), c = await api.customer(), k = (await api.book(c, p, MON_8)).body;
  const stranger = await api.addStaff((await api.addProvider()).businessId, 'owner');
  const service = { kind: 'exterior', name: 'Free wash', inclusions: 'None', durationMinutes: 30, prices: [] };
  const tries: [string, string, object?][] = [
    ['GET', `/v1/business/${p.businessId}`], ['PUT', `/v1/business/${p.businessId}`, {}], ['POST', `/v1/business/${p.businessId}/submit`, {}], ['GET', `/v1/business/${p.businessId}/reports`],
    ['GET', `/v1/business/${p.businessId}/team`], ['POST', `/v1/business/${p.businessId}/team`, { phone: '0712345678', role: 'manager' }], ['POST', `/v1/business/${p.businessId}/services`, service],
    ['PUT', `/v1/business/services/${p.exterior}`, service], ['PUT', `/v1/business/locations/${p.id}/hours`, { days: [] }], ['POST', `/v1/business/locations/${p.id}/bays`, { name: 'X' }],
    ['GET', `/v1/business/bookings/${k.id}`], ['POST', `/v1/business/bookings/${k.id}/status`, { status: 'vehicle_received' }], ['PUT', `/v1/business/bookings/${k.id}/assign`, {}],
    ['POST', `/v1/business/bookings/${k.id}/move`, { startsAt: MON_9 }], ['POST', `/v1/business/locations/${p.id}/walk-ins/plan`, { categoryId: api.saloon, serviceIds: [p.exterior] }],
  ];
  for (const [method, path, body] of tries) assert.equal((await call(method, path, body, stranger.token)).status, 404, `${method} ${path}`);
  assert.equal((await call('GET', '/v1/business/bookings?date=2027-01-04', undefined, stranger.token)).body.items.length, 0);

  const washer = await api.addStaff(p.businessId, 'wash_bay'), desk = await api.addStaff(p.businessId, 'front_desk');
  const seen = (await call('GET', '/v1/business/bookings?date=2027-01-04', undefined, washer.token)).body.items[0];
  assert.deepEqual([seen.customerPhone, seen.customerName, seen.registration.length > 0], [null, null, true], 'wash-bay staff do not see contact details');
  assert.equal((await call('GET', `/v1/business/bookings/${k.id}`, undefined, desk.token)).body.customerPhone, c.phone);
  for (const [method, path, body] of tries.slice(1, 10)) assert.equal((await call(method, path, body, washer.token)).status, 403, `wash bay ${method} ${path}`);
  assert.equal((await call('GET', `/v1/business/${p.businessId}/reports`, undefined, desk.token)).status, 403);
  assert.equal((await walkIn(p.id, p.exterior, washer.token)).status, 403);
  assert.equal((await call('POST', `/v1/business/bookings/${k.id}/status`, { status: 'vehicle_received' }, washer.token)).status, 403);
});

test('invites: only that phone can accept, managers cannot touch managers or the owner, removal is immediate', async () => {
  const p = await api.addProvider(), owner = await api.addStaff(p.businessId, 'owner'), manager = await api.addStaff(p.businessId, 'manager'), person = await api.signIn(), other = await api.signIn();
  const team = `/v1/business/${p.businessId}/team`;
  const sent = await call('POST', team, { phone: person.phone, role: 'front_desk' }, manager.token);
  assert.equal(sent.body.invites.length, 1);
  assert.ok(api.messages.some((m) => m.phone === person.phone && m.text.includes('invited you')));
  assert.equal((await call('POST', team, { phone: other.phone, role: 'manager' }, manager.token)).status, 403);
  const mine = (await call('GET', '/v1/business/me', undefined, person.token)).body;
  assert.deepEqual([mine.businesses.length, mine.invites.length], [0, 1], 'not staff before accepting');
  const answer = `/v1/business/invites/${mine.invites[0].id}/answer`;
  assert.equal((await call('POST', answer, { accept: true }, other.token)).status, 404);
  assert.equal((await call('POST', answer, { accept: true }, person.token)).status, 204);
  assert.equal((await call('GET', '/v1/business/me', undefined, person.token)).body.businesses[0].role, 'front_desk');
  const staff = (await call('GET', team, undefined, owner.token)).body.staff as any[], idOf = (u: { id: string }) => staff.find((s) => s.userId === u.id).id;
  assert.equal((await call('PUT', `${team}/${idOf(owner)}`, { remove: true }, manager.token)).status, 403);
  assert.equal((await call('PUT', `${team}/${idOf(owner)}`, { remove: true }, owner.token)).status, 403, 'a business always keeps its owner');
  assert.equal((await call('PUT', `${team}/${idOf(person)}`, { role: 'manager' }, manager.token)).status, 403);
  assert.equal((await call('PUT', `${team}/${idOf(person)}`, { remove: true }, manager.token)).status, 200);
  assert.equal((await call('GET', `/v1/business/${p.businessId}`, undefined, person.token)).status, 404);
});

test('walk-ins take the earliest free bay, queue behind bookings and never double-book', async () => {
  const p = await api.addProvider({ bays: 1 }), desk = await api.addStaff(p.businessId, 'front_desk'), c = await api.customer();
  await api.book(c, p, MON_8);
  await api.moveClock(at('07:30'), desk);
  const plan = (await call('POST', `/v1/business/locations/${p.id}/walk-ins/plan`, { categoryId: api.saloon, serviceIds: [p.exterior] }, desk.token)).body;
  assert.deepEqual([plan.startsAt, plan.totalKes, plan.now], [new Date(MON_9).toISOString(), 350, false], '30 minutes is too short for a 60-minute wash');
  const key = randomUUID(), first = await walkIn(p.id, p.exterior, desk.token, { requestKey: key, phone: '0712 555 000', name: 'Joy' });
  assert.deepEqual([first.status, first.body.status, first.body.source, first.body.customerPhone, first.body.registration], [201, 'waiting', 'walk_in', '+254712555000', 'KDM 100B']);
  assert.equal((await walkIn(p.id, p.exterior, desk.token, { requestKey: key })).body.id, first.body.id, 'a double tap adds one car');
  assert.equal((await api.book(await api.customer(), p, MON_9)).status, 409, 'the app no longer offers that time');
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => walkIn(p.id, p.exterior, desk.token, { registration: plate(i) })));
  assert.ok(many.every((m) => m.status === 201));
  assert.equal(new Set(many.map((m) => m.body.startsAt)).size, 8, 'each car gets its own time');
  const draft = await api.addProvider({ status: 'draft' }), o = await api.addStaff(draft.businessId, 'owner');
  assert.equal((await walkIn(draft.id, draft.exterior, o.token)).body.error.code, 'NOT_OPEN');
  api.clock.now = new Date(at('06:00'));
});

test('a wash that starts early keeps its bay busy for walk-ins', async () => {
  const p = await api.addProvider({ bays: 1 }), desk = await api.addStaff(p.businessId, 'front_desk');
  const k = (await api.book(await api.customer(), p, MON_9)).body;
  const plan = async () => (await call('POST', `/v1/business/locations/${p.id}/walk-ins/plan`, { categoryId: api.saloon, serviceIds: [p.exterior] }, desk.token)).body;
  assert.equal((await plan()).now, true, 'free at 6:00');
  for (const status of ['vehicle_received', 'washing']) await call('POST', `/v1/business/bookings/${k.id}/status`, { status }, desk.token);
  const during = await plan();
  assert.deepEqual([during.now, during.startsAt], [false, new Date(at('07:00')).toISOString()]);
  await call('POST', `/v1/business/bookings/${k.id}/status`, { status: 'completed' }, desk.token);
  assert.equal((await plan()).now, true, 'free again once finished');
});

test('bays, staff, moves: conflicts are refused and the customer is told', async () => {
  const p = await api.addProvider({ bays: 2 }), owner = await api.addStaff(p.businessId, 'owner'), washer = await api.addStaff(p.businessId, 'wash_bay');
  const a = await api.customer(), k1 = (await api.book(a, p, MON_8)).body, k2 = (await api.book(await api.customer(), p, MON_8)).body;
  const get = async (id: string) => (await call('GET', `/v1/business/bookings/${id}`, undefined, owner.token)).body;
  const [b1, b2] = [await get(k1.id), await get(k2.id)];
  assert.notEqual(b1.bayId, b2.bayId);
  assert.equal((await call('PUT', `/v1/business/bookings/${k1.id}/assign`, { bayId: b2.bayId }, owner.token)).body.error.code, 'BAY_BUSY');
  assert.equal((await call('PUT', `/v1/business/bays/${b1.bayId}`, { name: 'Bay 1', active: false }, owner.token)).body.error.code, 'BAY_IN_USE');
  const staffId = (await call('GET', `/v1/business/${p.businessId}/team`, undefined, owner.token)).body.staff.find((s: any) => s.userId === washer.id).id;
  assert.equal((await call('PUT', `/v1/business/bookings/${k1.id}/assign`, { staffId }, owner.token)).body.assignedStaffId, staffId);
  const elsewhere = await api.addStaff((await api.addProvider()).businessId, 'wash_bay');
  const foreign = (await api.one('SELECT id FROM business_staff WHERE user_id = $1', [elsewhere.id])).id;
  assert.equal((await call('PUT', `/v1/business/bookings/${k1.id}/assign`, { staffId: foreign }, owner.token)).status, 404);
  assert.equal((await call('POST', `/v1/business/bookings/${k1.id}/move`, { startsAt: MON_9 }, owner.token)).body.startsAt, new Date(MON_9).toISOString());
  assert.ok(api.messages.some((m) => m.phone === a.phone && m.text.includes('moved booking')));
  await call('POST', `/v1/business/bookings/${k1.id}/status`, { status: 'vehicle_received' }, owner.token);
  assert.equal((await call('POST', `/v1/business/bookings/${k1.id}/move`, { startsAt: MON_8 }, owner.token)).status, 409);
});

test('reports count finished washes in Nairobi days', async () => {
  const p = await api.addProvider({ bays: 2 }), owner = await api.addStaff(p.businessId, 'owner'), c = await api.customer();
  const k = (await api.book(c, p, MON_8)).body, gone = (await api.book(await api.customer(), p, MON_8)).body;
  const set = (id: string, status: string, reason?: string) => call('POST', `/v1/business/bookings/${id}/status`, { status, reason }, owner.token);
  await set(gone.id, 'cancelled', 'Customer did not arrive');
  await api.moveClock(at('08:05'), owner); await set(k.id, 'vehicle_received'); await set(k.id, 'washing');
  await api.moveClock(at('08:45'), owner); await set(k.id, 'completed');
  const report = (await call('GET', `/v1/business/${p.businessId}/reports?from=2027-01-03&to=2027-01-05`, undefined, owner.token)).body;
  assert.deepEqual([report.appBookings, report.walkIns, report.completed, report.cancelled, report.valueKes, report.averageWashMinutes], [2, 0, 1, 1, 350, 40]);
  assert.deepEqual(report.days, [{ date: '2027-01-03', completed: 0, valueKes: 0 }, { date: '2027-01-04', completed: 1, valueKes: 350 }, { date: '2027-01-05', completed: 0, valueKes: 0 }]);
  assert.deepEqual(report.services, [{ name: 'exterior', count: 1, valueKes: 350 }]);
  await api.moveClock(at('06:00', '2027-01-05'), owner);
  assert.equal((await call('GET', `/v1/business/bookings?businessId=${p.businessId}&open=true`, undefined, owner.token)).body.items.length, 1, 'a vehicle left overnight still shows');
  api.clock.now = new Date(at('06:00'));
});

test('web sessions: the refresh token stays in a protected cookie and needs our header', async () => {
  const phone = '+254712777001', web = { 'content-type': 'application/json', 'x-washout-client': 'web' };
  const post = (path: string, body: object, headers: Record<string, string>) => fetch(api.origin + path, { method: 'POST', headers, body: JSON.stringify(body) });
  await post('/v1/auth/otp/request', { phone }, web);
  const r = await post('/v1/auth/otp/verify', { phone, code: api.lastCode(phone) }, web), set = r.headers.get('set-cookie')!;
  assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/);
  assert.equal(((await r.json()) as any).refreshToken, undefined);
  const cookie = set.split(';')[0]!;
  assert.equal((await post('/v1/auth/refresh', {}, { 'content-type': 'application/json', cookie })).status, 400, 'refused without the header');
  const next = await post('/v1/auth/refresh', {}, { ...web, cookie });
  assert.equal(next.status, 200);
  assert.equal((await post('/v1/auth/refresh', {}, { ...web, cookie })).status, 401, 'each cookie works once');
});
test('a location shows several photos, the owner picks the cover, and removed ones leave storage', async () => {
  const p = await api.addProvider(), t = (await api.addStaff(p.businessId, 'owner')).token, desk = (await api.addStaff(p.businessId, 'front_desk')).token, other = (await api.addStaff((await api.addProvider()).businessId, 'owner')).token;
  after(() => rm(`${localMedia}locations/${p.id}`, { recursive: true, force: true }));
  assert.deepEqual([(await upload(p.id, JPG, desk)).status, (await upload(p.id, JPG, other)).status], [403, 404]);
  // Ten at once: only eight fit, however they race.
  const sent = await Promise.all(Array.from({ length: 10 }, () => upload(p.id, JPG, t)));
  assert.equal(sent.filter((r) => r.status === 201).length, 8); assert.equal(sent.filter((r) => r.status === 409).length, 2);
  const mine = async () => (await call('GET', `/v1/business/${p.businessId}`, undefined, t)).body.locations[0], seen = async () => (await call('GET', `/v1/providers/${p.id}`)).body;
  const all = (await mine()).photos as { id: string; url: string }[];
  assert.equal(all.length, 8); assert.equal((await readdir(`${localMedia}locations/${p.id}`)).length, 8, 'refused ones are not kept');
  const path = (id: string) => `/v1/business/locations/${p.id}/photos/${id}`;
  assert.equal((await call('POST', `${path(all[5]!.id)}/cover`, {}, t)).body.locations[0].photoUrl, all[5]!.url);
  assert.deepEqual([(await seen()).photoUrl, (await seen()).photoUrls[0], (await seen()).photoUrls.length], [all[5]!.url, all[5]!.url, 8]);
  assert.equal((await call('DELETE', path(all[5]!.id), undefined, other)).status, 404);
  assert.equal((await call('DELETE', path(all[5]!.id), undefined, t)).body.locations[0].photoUrl, all[0]!.url, 'the next one becomes the cover');
  assert.equal((await fetch(api.origin + all[5]!.url)).status, 404);
  for (const x of [1, 2, 3, 4, 6, 7]) await call('DELETE', path(all[x]!.id), undefined, t);
  assert.equal((await call('DELETE', path(all[0]!.id), undefined, t)).body.error.code, 'LAST_PHOTO');
});

test('finding a booking: any day, by plate, reference, name or phone, and contacts stay hidden from the wash bay', async () => {
  const p = await api.addProvider(), c = await api.customer(), owner = await api.addStaff(p.businessId, 'owner'), bay = await api.addStaff(p.businessId, 'wash_bay'), other = await api.addStaff((await api.addProvider()).businessId, 'owner');
  await call('PUT', '/v1/me', { fullName: 'Zawadi Findme', acceptPrivacy: true }, c.token);
  const k = (await api.book(c, p, MON_9)).body, plate = k.registration.replace(/\s/g, '').toLowerCase();
  const find = async (q: string, who = owner) => (await call('GET', `/v1/business/${p.businessId}/find?q=${encodeURIComponent(q)}`, undefined, who.token)).body.items.map((x: any) => x.id);
  for (const q of [plate, k.reference.toLowerCase(), 'zawadi', c.phone.replace('+254', '0')]) assert.deepEqual(await find(q), [k.id], q);
  assert.deepEqual([await find('%%'), await find('zawadi', bay), await find(plate, bay), await find(plate, other)], [[], [], [k.id], []]);
  const hours = (await call('GET', `/v1/business/${p.businessId}/reports?from=2027-01-04&to=2027-01-04`, undefined, owner.token)).body.hours;
  assert.deepEqual(hours, [{ weekday: 1, hour: 9, count: 1 }]);
});
