import assert from 'node:assert/strict';
import { readdir, rm } from 'node:fs/promises';
import { after, test } from 'node:test';
import { localMedia } from '../src/lib/storage.ts';
import { startApi, MON_9 } from './helper.ts';

const api = await startApi();
const PASSWORD = 'clean car 42';
const skipWait = () => api.pool.query(`DELETE FROM rate_limits WHERE key LIKE 'otp-gap:%'`);
const named = async () => { const u = await api.signIn(); await api.call('PUT', '/v1/me', { fullName: 'Asha Wanjiru', acceptPrivacy: true }, u.token); return u; };
async function addEmail(token: string, email: string) {
  await api.call('POST', '/v1/me/email/request', { email }, token);
  return api.call('PUT', '/v1/me/email', { email, code: await api.emailCode(email, /Confirm/) }, token);
}
const askDelete = async (u: { token: string }) => { await skipWait(); return api.call('POST', '/v1/me/delete/request', {}, u.token); };
const remove = async (u: { token: string; phone: string }) => { assert.equal((await askDelete(u)).status, 200); return api.call('POST', '/v1/me/delete', { code: api.lastCode(u.phone) }, u.token); };

test('a password needs a verified email, then the current password, and signs other devices out', async () => {
  const u = await named(), email = 'asha@example.com', set = (b: object, token = u.token) => api.call('PUT', '/v1/me/password', b, token);
  assert.equal((await set({ password: PASSWORD })).body.error.code, 'EMAIL_REQUIRED');
  const added = await addEmail(u.token, email);
  assert.deepEqual([added.body.email, added.body.hasPassword], [email, false]);
  assert.equal((await set({ password: 'short' })).status, 400);
  assert.equal((await set({ password: PASSWORD })).body.hasPassword, true);
  const second = (await api.call('POST', '/v1/auth/email/sign-in', { email, password: PASSWORD })).body.accessToken as string;
  for (const current of [undefined, 'not the password']) assert.equal((await set({ current, password: 'another car 43' })).body.error.code, 'WRONG_PASSWORD');
  assert.equal((await set({ current: PASSWORD, password: 'another car 43' })).status, 200);
  assert.equal((await api.call('GET', '/v1/me', undefined, second)).status, 401, 'the other device is signed out');
  assert.equal((await api.call('GET', '/v1/me', undefined, u.token)).status, 200, 'this one stays');
  assert.equal((await api.call('POST', '/v1/auth/email/sign-in', { email, password: PASSWORD })).status, 400);
  assert.equal((await api.call('POST', '/v1/auth/email/sign-in', { email, password: 'another car 43' })).status, 200);
  assert.deepEqual((await api.call('POST', '/v1/me/sign-out-others', {}, u.token)).body, { ended: 1 });
});

test('deleting a customer needs a code and no open booking, then nothing personal is left', async () => {
  const p = await api.addProvider(), c = await api.customer(), desk = await api.addStaff(p.businessId, 'front_desk');
  await api.call('PUT', '/v1/me', { fullName: 'Njeri Kamau', acceptPrivacy: true }, c.token);
  await addEmail(c.token, 'njeri@example.com'); await api.call('PUT', '/v1/me/password', { password: PASSWORD }, c.token);
  const k = (await api.book(c, p, MON_9)).body;
  const busy = await askDelete(c);
  assert.deepEqual([busy.status, busy.body.error.code], [409, 'BOOKINGS_OPEN']);
  await api.pool.query(`UPDATE bookings SET status = 'collected' WHERE id = $1`, [k.id]);
  assert.equal((await askDelete(c)).status, 200);
  const code = api.lastCode(c.phone);
  assert.equal((await api.call('POST', '/v1/me/delete', { code: code === '000000' ? '111111' : '000000' }, c.token)).status, 400);
  assert.equal((await api.call('GET', '/v1/me', undefined, c.token)).status, 200, 'a wrong code deletes nothing');
  assert.equal((await api.call('POST', '/v1/me/delete', { code }, c.token)).status, 204);

  assert.equal((await api.call('GET', '/v1/me', undefined, c.token)).status, 401);
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: c.refresh })).status, 401);
  assert.equal((await api.call('POST', '/v1/auth/email/sign-in', { email: 'njeri@example.com', password: PASSWORD })).status, 400);
  await api.emailCode('njeri@example.com', /deleted/);
  for (const table of ['users', 'customer_profiles', 'auth_accounts', 'auth_verifications', 'otp_codes', 'vehicles', 'notifications', 'business_invites']) {
    const all = JSON.stringify((await api.pool.query(`SELECT * FROM ${table}`)).rows);
    assert.ok(![c.phone, 'njeri@example.com', 'Njeri'].some((x) => all.includes(x)), `${table} still knows the person`);
  }
  const seen = (await api.call('GET', `/v1/business/bookings/${k.id}`, undefined, desk.token)).body;
  assert.deepEqual([seen.reference, seen.customerName, seen.customerPhone], [k.reference, null, null], 'the car wash keeps its record without the person');

  await skipWait();
  const again = await api.signIn(c.phone);
  assert.notEqual(again.id, c.id, 'the same number starts a new account');
});

test('deleting an owner closes the business for customers and team, once no booking is open', async () => {
  const p = await api.addProvider(), owner = await api.addStaff(p.businessId, 'owner'), manager = await api.addStaff(p.businessId, 'manager'), c = await api.customer();
  await api.call('POST', `/v1/business/${p.businessId}/team`, { phone: '0711222333', role: 'wash_bay' }, owner.token);
  const k = (await api.book(c, p, MON_9)).body;
  assert.equal((await askDelete(owner)).body.error.code, 'BOOKINGS_OPEN');
  assert.equal((await api.call('GET', `/v1/providers/${p.id}`)).status, 200, 'a refused request changes nothing');
  await api.pool.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [k.id]);
  assert.equal((await remove(owner)).status, 204);
  assert.equal((await api.call('GET', `/v1/providers/${p.id}`)).status, 404);
  assert.notEqual((await api.book(c, p, MON_9)).status, 201);
  assert.deepEqual((await api.call('GET', '/v1/business/me', undefined, manager.token)).body.businesses, []);
  assert.deepEqual(await api.one('SELECT status, contact_name, email FROM businesses WHERE id = $1', [p.businessId]), { status: 'closed', contact_name: '', email: null });
  assert.equal((await api.one('SELECT count(*)::int AS n FROM business_invites WHERE business_id = $1', [p.businessId])).n, 0);

  const admin = await api.signIn(); await api.pool.query(`UPDATE users SET platform_role = 'admin' WHERE id = $1`, [admin.id]);
  const shown = (await api.call('GET', `/v1/admin/businesses/${p.businessId}`, undefined, admin.token)).body;
  assert.deepEqual([shown.status, shown.owner, shown.history[0].action, shown.history[0].by], ['closed', null, 'closed', 'Deleted account']);
  assert.equal((await api.call('POST', `/v1/admin/businesses/${p.businessId}/review`, { decision: 'approved' }, admin.token)).status, 409, 'a closed business stays closed');
});

test('a team member who deletes their account leaves the business running', async () => {
  const p = await api.addProvider(), owner = await api.addStaff(p.businessId, 'owner'), washer = await api.addStaff(p.businessId, 'wash_bay');
  assert.equal((await remove(washer)).status, 204);
  assert.equal((await api.call('GET', `/v1/providers/${p.id}`)).status, 200);
  assert.deepEqual((await api.call('GET', `/v1/business/${p.businessId}/team`, undefined, owner.token)).body.staff.map((s: any) => s.role), ['owner']);
});
test('a profile picture replaces the old one, can be removed, and goes with the account', async () => {
  const c = await api.customer(), JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]), folder = `${localMedia}people/${c.id}`;
  after(() => rm(folder, { recursive: true, force: true }));
  const send = (body: Buffer) => fetch(`${api.origin}/v1/me/photo`, { method: 'PUT', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${c.token}` }, body: new Uint8Array(body) });
  assert.equal((await send(JPG)).status, 409, 'an account without a name has no profile yet');
  await api.call('PUT', '/v1/me', { fullName: 'Njeri Kamau', acceptPrivacy: true }, c.token);
  assert.equal((await send(Buffer.from('<script>'.repeat(40)))).status, 400);
  const one = await (await send(JPG)).json() as { photoUrl: string }, two = await (await send(JPG)).json() as { photoUrl: string };
  assert.match(two.photoUrl, /^\/media\/people\//); assert.notEqual(one.photoUrl, two.photoUrl);
  assert.equal((await readdir(folder)).length, 1, 'the old one is removed');
  assert.equal((await api.call('DELETE', '/v1/me/photo', undefined, c.token)).body.photoUrl, null);
  assert.equal((await readdir(folder)).length, 0);
  await send(JPG); await skipWait(); await remove(c);
  for (let i = 0; i < 50 && (await readdir(folder)).length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal((await readdir(folder)).length, 0, 'deleting the account removes the picture');
});
