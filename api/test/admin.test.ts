import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordError, watched } from '../src/lib/health.ts';
import { startApi, MON_9 } from './helper.ts';

const api = await startApi();
const get = (path: string, token: string) => api.call('GET', path, undefined, token);
const staff = async (role: string, name = 'Wanjiku') => {
  const u = await api.signIn(); await api.call('PUT', '/v1/me', { fullName: name, acceptPrivacy: true }, u.token);
  await api.pool.query('UPDATE users SET platform_role = $2 WHERE id = $1', [u.id, role]); return u;
};
const admin = await staff('admin'), finance = await staff('finance', 'Fatma'), support = await staff('support', 'Sam');
const last = (action: string) => api.one('SELECT * FROM audit_logs WHERE action = $1 ORDER BY id DESC LIMIT 1', [action]);

test('each role reaches only its own pages, and outsiders are told nothing', async () => {
  const outsider = await api.signIn(), pages = ['overview', 'businesses', 'customers', 'bookings', 'controls', 'status', 'team', 'audit', 'finance'];
  const open = async (u: { token: string }) => (await Promise.all(pages.map(async (p) => [p, (await get(`/v1/admin/${p}`, u.token)).status] as const))).filter(([, s]) => s === 200).map(([p]) => p);
  for (const p of pages) assert.equal((await get(`/v1/admin/${p}`, outsider.token)).status, 404, p);
  assert.deepEqual(await open(admin), pages);
  assert.deepEqual(await open(finance), ['overview', 'businesses', 'bookings', 'audit', 'finance']);
  assert.deepEqual(await open(support), ['overview', 'businesses', 'customers', 'bookings', 'status']);
  assert.equal((await get('/v1/admin/customers', finance.token)).status, 403);
  const p = await api.addProvider({ status: 'submitted' });
  assert.equal((await api.call('POST', `/v1/admin/businesses/${p.businessId}/review`, { decision: 'approved' }, support.token)).status, 403);
  const me = (await get('/v1/me', support.token)).body;
  assert.deepEqual([me.admin, me.adminCan.includes('customers'), me.adminCan.includes('team'), 'platformRole' in me], [true, true, false, false]);
});

test('customers are found by name, phone or plate, and suspending ends every session', async () => {
  const c = await api.customer(); await api.call('PUT', '/v1/me', { fullName: 'Njeri Kamau', acceptPrivacy: true }, c.token);
  const plate = (await get('/v1/vehicles', c.token)).body.items[0].registration as string;
  const find = async (q: string) => (await get(`/v1/admin/customers?q=${encodeURIComponent(q)}`, support.token)).body.items.map((x: any) => x.id);
  for (const q of ['njeri', c.phone, c.phone.replace('+254', '0'), plate, plate.replace(' ', '').toLowerCase()]) assert.ok((await find(q)).includes(c.id), q);
  assert.deepEqual(await find('nobody by this name'), []);
  assert.ok(!(await find('Wanjiku')).includes(admin.id), 'WashOut staff are not customers');
  const set = (status: string, reason?: string, id = c.id, by = support) => api.call('POST', `/v1/admin/customers/${id}/status`, { status, reason }, by.token);
  assert.equal((await set('suspended')).status, 400);
  assert.equal((await set('suspended', 'Repeated false bookings')).body.status, 'suspended');
  assert.equal((await get('/v1/me', c.token)).status, 401);
  assert.equal((await set('suspended', 'Again')).status, 409);
  assert.equal((await set('active', 'Checked, a mistake')).body.status, 'active');
  assert.deepEqual([(await last('user.suspended')).reason, (await last('user.restored')).actor_user_id], ['Repeated false bookings', support.id]);
  assert.equal((await set('suspended', 'Trying it', admin.id)).body.error.code, 'WASHOUT_STAFF');
  assert.equal((await set('suspended', 'Trying it', support.id)).body.error.code, 'OWN_ACCOUNT');
});

test('a booking cancelled by WashOut frees the bay and tells both sides', async () => {
  const p = await api.addProvider({ name: 'Cancel Wash' }), c = await api.customer(), k = (await api.book(c, p, MON_9)).body;
  const cancel = (by: { token: string }, reason?: string) => api.call('POST', `/v1/admin/bookings/${k.id}/cancel`, { reason }, by.token);
  assert.equal((await cancel(finance, 'Closed today')).status, 403);
  assert.equal((await cancel(support)).status, 400);
  for (const q of [k.reference, 'cancel wash', c.phone]) assert.deepEqual((await get(`/v1/admin/bookings?q=${encodeURIComponent(q)}`, finance.token)).body.items.map((x: any) => x.id), [k.id], q);
  api.messages.length = 0;
  const done = await cancel(support, 'Water supply is off');
  assert.deepEqual([done.status, done.body.status, done.body.canCancel, done.body.events.at(-1).reason], [200, 'cancelled', false, 'Water supply is off']);
  assert.deepEqual(api.messages.map((m) => m.phone).sort(), ['+254700000009', c.phone].sort());
  assert.equal((await cancel(support, 'Twice')).status, 409);
  assert.equal((await api.book(await api.customer(), p, MON_9)).status, 201, 'someone else can take the time');
});

test('controls change what customers can do straight away, and every change is recorded', async () => {
  const put = (body: object) => api.call('PUT', '/v1/admin/controls', body, admin.token), p = await api.addProvider({ bays: 3 }), c = await api.customer();
  assert.equal((await put({ nonsense: true })).status, 400);
  assert.equal((await put({ paymentsOpen: true })).body.error.code, 'NOT_CONNECTED');
  await put({ bookingsOpen: false });
  assert.equal((await api.book(c, p, MON_9)).body.error.code, 'BOOKINGS_PAUSED');
  assert.deepEqual((await last('controls.changed')).details, { bookingsOpen: { from: true, to: false } });
  await put({ bookingsOpen: true, maxOpenBookings: 1 });
  assert.equal((await api.book(c, p, MON_9)).status, 201);
  assert.equal((await api.book(c, p, MON_9)).body.error.code, 'TOO_MANY_BOOKINGS');
  await put({ maxOpenBookings: null, supportPhone: '+254711000222', registrationsOpen: false });
  assert.deepEqual((await api.call('GET', '/v1/support')).body, { phone: '+254711000222', email: 'support@washout.online' });
  assert.equal((await api.call('POST', '/v1/business', { name: 'New Wash', contactName: 'Ali', phone: '0712000111' }, c.token)).body.error.code, 'REGISTRATIONS_PAUSED');
  await put({ registrationsOpen: true, maintenance: true, maintenanceMessage: 'Back at 3 PM.' });
  const closed = await api.call('GET', '/v1/providers');
  assert.deepEqual([closed.status, closed.body.error.message], [503, 'Back at 3 PM.']);
  assert.equal((await get('/v1/me', c.token)).status, 200);
  assert.equal((await put({ maintenance: false })).body.settings.maintenance, false, 'admins can turn it off again');
  assert.equal((await api.call('GET', '/v1/providers')).status, 200);
});

test('vehicle types can be added, renamed and hidden', async () => {
  const add = await api.call('POST', '/v1/admin/vehicle-types', { name: 'Tuk-tuk 2' }, admin.token), t = add.body.vehicleTypes.at(-1);
  assert.deepEqual([add.status, t.name], [201, 'Tuk-tuk 2']);
  assert.equal((await api.call('POST', '/v1/admin/vehicle-types', { name: 'Saloon' }, admin.token)).body.error.code, 'TYPE_EXISTS');
  await api.call('PUT', `/v1/admin/vehicle-types/${t.id}`, { name: 'Three-wheeler', active: false }, admin.token);
  assert.ok(!(await api.call('GET', '/v1/vehicle-categories')).body.items.some((x: any) => x.id === t.id));
});

test('the team: only admins change roles, and nobody changes their own', async () => {
  const u = await api.signIn(), put = (phone: string, role: string | null, by = admin) => api.call('PUT', '/v1/admin/team', { phone, role }, by.token);
  assert.equal((await put(u.phone, 'support', support)).status, 403);
  assert.equal((await put('0799999998', 'support')).body.error.code, 'NO_ACCOUNT');
  assert.equal((await put(admin.phone, null)).body.error.code, 'OWN_ACCOUNT');
  assert.ok((await put(u.phone, 'support')).body.items.some((x: any) => x.id === u.id && x.role === 'support'));
  assert.equal((await get('/v1/admin/overview', u.token)).status, 200);
  await put(u.phone, null);
  assert.equal((await get('/v1/admin/overview', u.token)).status, 404, 'access ends at once');
  const log = (await get('/v1/admin/audit?type=user', finance.token)).body.items[0];
  assert.deepEqual([log.action, log.details, log.by], ['user.role_changed', { from: 'support', to: null }, 'Wanjiku']);
});

test('the status page shows a failing service, then its recovery', async () => {
  const sms = async () => (await get('/v1/admin/status', support.token)).body.services.find((s: any) => s.id === 'sms');
  assert.equal((await sms()).state, 'unknown');
  let down = true;
  const send = watched(api.pool, 'sms', async () => { if (down) throw new Error('No balance'); });
  await assert.rejects(send(), /No balance/, 'the caller still sees the failure');
  assert.deepEqual([(await sms()).state, (await sms()).lastError, (await sms()).errors], ['problem', 'No balance', 1]);
  down = false; await send();
  assert.equal((await sms()).state, 'ok');
  const { history } = (await get('/v1/admin/status', support.token)).body, now = (id: string, h = history) => h.filter((x: any) => x.service === id).at(-1);
  assert.equal(history.length, 6 * 24);
  assert.deepEqual([now('sms').ok, now('sms').failed, now('email').ok, now('email').ms], [1, 1, 0, null]);
  assert.ok(now('api').ok > 5 && now('api').failed === 0);
  const days = (await get('/v1/admin/status?range=quarter', support.token)).body.history;
  assert.deepEqual([days.length, now('sms', days).failed], [6 * 90, 1]);
  await recordError(api.pool, 'api', 'Refused +254712345678 and a.b@example.com');
  const all = (await get('/v1/admin/status', support.token)).body;
  assert.deepEqual([all.errors[0].message, all.services.find((s: any) => s.id === 'payments').state], ['Refused [number] and [email]', 'off']);
});

test('the overview counts today, and private notes stay with the team', async () => {
  const o = (await get('/v1/admin/overview', finance.token)).body;
  assert.equal(o.days.length, 14); assert.equal(o.days.at(-1).date, '2027-01-04');
  assert.ok(o.bookings >= 1 && o.cancelled >= 1 && o.customers >= 1);
  const p = await api.addProvider(), owner = await api.addStaff(p.businessId, 'owner'), url = `/v1/admin/businesses/${p.businessId}/notes`;
  assert.equal((await api.call('POST', url, { body: 'Called, waiting for the permit' }, owner.token)).status, 404);
  assert.equal((await api.call('POST', url, { body: 'Called, waiting for the permit' }, support.token)).body.items[0].by, 'Sam');
  assert.ok(!JSON.stringify((await get(`/v1/business/${p.businessId}`, owner.token)).body).includes('permit'));
});

test('the team sees what is happening, which car washes need a call, and can search everything they may open', async () => {
  const p = await api.addProvider({ name: 'Quiet Corner Wash' }), c = await api.customer(); await api.call('PUT', '/v1/me', { fullName: 'Zawadi Muthoni', acceptPrivacy: true }, c.token);
  const k = (await api.book(c, p, MON_9)).body, live = async () => (await get('/v1/admin/live', finance.token)).body;
  const seen = (await live()).feed[0];
  assert.deepEqual([seen.what, seen.bookingId, seen.businessName], ['booked', k.id, 'Quiet Corner Wash']);
  assert.ok(!JSON.stringify(await live()).includes('Zawadi'), 'no customer names in the feed');
  assert.ok(!(await live()).watch.some((w: any) => w.id === p.businessId));
  await api.pool.query(`UPDATE bookings SET starts_at = starts_at - interval '2 days', ends_at = ends_at - interval '2 days' WHERE id = $1`, [k.id]);
  assert.deepEqual((await live()).watch.find((w: any) => w.id === p.businessId).reasons, ['1 booked car never marked as received']);

  const find = async (q: string, by = support) => (await get(`/v1/admin/find?q=${encodeURIComponent(q)}`, by.token)).body;
  assert.deepEqual((await find('quiet corner')).businesses.map((b: any) => b.id), [p.businessId]);
  assert.deepEqual((await find(k.registration.replace(' ', '').toLowerCase())).bookings.map((b: any) => b.id), [k.id]);
  assert.deepEqual((await find('zawadi')).customers.map((x: any) => x.id), [c.id]);
  assert.deepEqual((await find('zawadi', finance)).customers, [], 'finance cannot look up customers');
  assert.equal((await get('/v1/admin/find?q=quiet', c.token)).status, 404);
  const perf = (await get(`/v1/admin/businesses/${p.businessId}/performance`, support.token)).body;
  assert.deepEqual([perf.now.missed, perf.now.bookings, perf.days.length, perf.hours.length], [1, 1, 30, 1]);
});
