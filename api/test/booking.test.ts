import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { MON_8, at, startApi } from './helper.ts';

const api = await startApi();

test('PRD 11.1: a confirmed booking has a reference and appears in history and the provider queue', async () => {
  const p = await api.addProvider(), c = await api.customer(), staff = await api.addStaff(p.businessId, 'front_desk');
  const b = await api.book(c, p, MON_8);
  assert.equal(b.status, 201);
  assert.match(b.body.reference, /^WO-\d{6}$/);
  assert.equal(b.body.status, 'confirmed');
  assert.equal(b.body.totalKes, 350);
  const history = (await api.call('GET', '/v1/bookings', undefined, c.token)).body.items;
  assert.equal(history[0].id, b.body.id);
  const queue = (await api.call('GET', '/v1/business/bookings?date=2027-01-04', undefined, staff.token)).body.items;
  assert.equal(queue[0].reference, b.body.reference);
  assert.match(api.messages.at(-1)!.text, /^WashOut: .*confirmed/);
  assert.equal((await api.call('GET', '/v1/notifications', undefined, c.token)).body.unread, 1);
});

test('PRD 11.1: 30 people racing for the last slot, exactly one wins', async () => {
  const p = await api.addProvider({ bays: 1 });
  const people = await Promise.all(Array.from({ length: 30 }, () => api.customer()));
  const results = await Promise.all(people.map((c) => api.book(c, p, MON_8)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.body.error?.code === 'SLOT_UNAVAILABLE').length, 29);
  const { rows } = await api.pool.query('SELECT count(*)::int n FROM bookings WHERE location_id = $1', [p.id]);
  assert.equal(rows[0].n, 1, 'no booking is stored for the others');
});
test('racing overlapping times fills each bay once', async () => {
  const p = await api.addProvider({ bays: 3 });
  const people = await Promise.all(Array.from({ length: 24 }, () => api.customer()));
  await Promise.all(people.map((c, i) => api.book(c, p, at(['08:00', '08:30', '09:00', '09:30'][i % 4]!))));
  const { rows } = await api.pool.query(
    `SELECT count(*)::int n FROM bookings a JOIN bookings b ON a.bay_id = b.bay_id AND a.id < b.id
       AND tstzrange(a.starts_at,a.ends_at) && tstzrange(b.starts_at,b.ends_at) WHERE a.location_id = $1`, [p.id]);
  assert.equal(rows[0].n, 0);
});
test('the database refuses an overlap even if application checks are bypassed', async () => {
  const p = await api.addProvider(), c = await api.customer();
  const b = await api.book(c, p, MON_8);
  await assert.rejects(api.pool.query(
    `INSERT INTO bookings (reference, source, location_id, bay_id, registration, vehicle_label, category_id, status, starts_at, ends_at, total_kes)
     SELECT 'WO-1', 'walk_in', location_id, bay_id, 'X', 'X', category_id, 'confirmed', starts_at + interval '30 min', ends_at, 1 FROM bookings WHERE id = $1`,
    [b.body.id]), { constraint: 'bookings_no_bay_overlap' });
});

test('PRD 11.1: hours, past times, grid and booking window are checked', async () => {
  const p = await api.addProvider(), c = await api.customer();
  for (const t of [at('07:00'), at('11:30'), at('12:00'), at('08:10'), at('09:00', '2027-01-10'), at('09:00', '2027-01-02'), at('09:00', '2027-03-01')]) {
    assert.equal((await api.book(c, p, t)).body.error?.code, 'OUTSIDE_HOURS', t);
  }
  const slots = (await api.call('GET', `/v1/providers/${p.id}/slots?date=2027-01-04&serviceIds=${p.exterior}`)).body.slots;
  assert.deepEqual([slots[0].startsAt, slots.at(-1).startsAt], ['2027-01-04T05:00:00.000Z', '2027-01-04T08:00:00.000Z']);
});
test('PRD 11.1: a changed price is shown before it is accepted', async () => {
  const p = await api.addProvider(), c = await api.customer();
  await api.pool.query('UPDATE service_prices SET price_kes = 400 WHERE service_id = $1', [p.exterior]);
  const r = await api.book(c, p, MON_8);
  assert.equal(r.status, 409);
  assert.deepEqual([r.body.error.code, r.body.error.details.totalKes], ['PRICE_CHANGED', 400]);
  const ok = await api.book(c, p, MON_8, { expectedTotalKes: 400 });
  await api.pool.query('UPDATE service_prices SET price_kes = 900 WHERE service_id = $1', [p.exterior]);
  assert.equal((await api.call('GET', `/v1/bookings/${ok.body.id}`, undefined, c.token)).body.totalKes, 400, 'agreed price is kept');
});
test('several services add up in price and time', async () => {
  const p = await api.addProvider(), c = await api.customer();
  const b = await api.book(c, p, MON_8, { serviceIds: [p.exterior, p.interior], expectedTotalKes: 850 });
  assert.equal(b.body.endsAt, '2027-01-04T06:30:00.000Z');
  assert.equal(b.body.services.length, 2);
});
test('a repeated request does not create a second booking', async () => {
  const p = await api.addProvider({ bays: 2 }), c = await api.customer(), requestKey = randomUUID();
  const r = await Promise.all([1, 2, 3].map(() => api.book(c, p, MON_8, { requestKey })));
  assert.equal(new Set(r.map((x) => x.body.id)).size, 1);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 200, 201]);
});
test('unapproved providers are hidden and cannot be booked', async () => {
  const p = await api.addProvider({ status: 'submitted', name: 'Hidden Wash' }), c = await api.customer();
  assert.equal((await api.call('GET', '/v1/providers?q=Hidden')).body.items.length, 0);
  assert.equal((await api.call('GET', `/v1/providers/${p.id}`)).status, 404);
  assert.equal((await api.book(c, p, MON_8)).status, 404);
});
test('notifications are sorted by kind, and only the owner marks or clears the chosen ones', async () => {
  const p = await api.addProvider(), c = await api.customer(), other = await api.customer(), b = await api.book(c, p, MON_8);
  await api.pool.query(`INSERT INTO notifications (user_id, booking_id, title, body) VALUES ($1, $2, 'Wash started', 'x'), ($1, $2, 'Payment received', 'x')`, [c.id, b.body.id]);
  const list = async () => (await api.call('GET', '/v1/notifications', undefined, c.token)).body, say = (what: string, body: object, u = c) => api.call('POST', `/v1/notifications/${what}`, body, u.token);
  const all = (await list()).items as { id: string; kind: string }[], id = (kind: string) => all.find((n) => n.kind === kind)!.id;
  assert.deepEqual(all.map((n) => n.kind).sort(), ['booking', 'payment', 'wash']);
  await say('read', { ids: [id('wash')] }); assert.equal((await list()).unread, 2);
  await say('read', { ids: [id('payment')] }, other); await say('clear', { ids: all.map((n) => n.id) }, other);
  assert.deepEqual([(await list()).items.length, (await list()).unread], [3, 2], 'nobody else can touch them');
  assert.equal((await say('clear', {})).status, 400, 'clearing needs a list');
  assert.equal((await say('clear', { ids: [id('payment')] })).status, 204); assert.equal((await list()).items.length, 2);
  await say('read', {}); assert.equal((await list()).unread, 0);
});
