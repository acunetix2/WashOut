import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getMigrations } from 'better-auth/db/migration';
import { createAuth } from '../src/lib/betterAuth.ts';
import { startApi } from './helper.ts';

const api = await startApi();
const post = (path: string, body: unknown, token?: string) => api.call('POST', path, body, token);
const put = (path: string, body: unknown, token?: string) => api.call('PUT', path, body, token);
const skipWait = async () => { for (const k of await api.redis.keys(`${api.name}:rl:otp-gap:*`)) await api.redis.del(k); };
const PASSWORD = 'clean car 42';
async function signUp(email: string, password = PASSWORD) {
  assert.equal((await post('/v1/auth/email/sign-up', { email })).status, 200);
  const code = await api.emailCode(email, /code/);
  return post('/v1/auth/email/sign-up/verify', { email, code, fullName: 'Asha Wanjiru', password, acceptPrivacy: true });
}
const phoneCode = async (phone: string) => { await skipWait(); assert.equal((await post('/v1/auth/otp/request', { phone })).status, 200); return api.lastCode(phone); };

test('our tables have every column Better Auth needs', async () => {
  const auth = createAuth(api.deps);
  const { toBeCreated, toBeAdded } = await getMigrations(auth.options);
  assert.deepEqual([toBeCreated, toBeAdded], [[], []]);
});
test('email sign-up needs the code, a password and the privacy notice, then a phone before booking', async () => {
  const email = 'asha@example.com';
  await post('/v1/auth/email/sign-up', { email: ' Asha@Example.com ' });
  assert.equal((await api.one('SELECT count(*)::int AS n FROM users WHERE email = $1', [email])).n, 0, 'no account before the code');
  const code = await api.emailCode(email, /code/);
  const body = { email, code, fullName: 'Asha Wanjiru', password: PASSWORD, acceptPrivacy: true };
  assert.equal((await post('/v1/auth/email/sign-up/verify', { ...body, password: 'short' })).status, 400);
  assert.equal((await post('/v1/auth/email/sign-up/verify', { ...body, acceptPrivacy: false })).status, 400);
  assert.equal((await post('/v1/auth/email/sign-up/verify', { ...body, code: code === '000000' ? '111111' : '000000' })).body.error.code, 'WRONG_CODE');
  const r = await post('/v1/auth/email/sign-up/verify', body);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.user.email, r.body.user.phone, r.body.user.fullName], [email, null, 'Asha Wanjiru']);
  assert.equal((await post('/v1/auth/email/sign-up/verify', body)).status, 400, 'a code works once');
  const vehicle = { registration: 'KDL 900A', make: 'Toyota', model: 'Vitz', categoryId: api.saloon }, token = r.body.accessToken;
  assert.equal((await post('/v1/vehicles', vehicle, token)).body.error.code, 'PHONE_REQUIRED');
  const phone = '+254712111001';
  const me = await put('/v1/me/phone', { phone, code: await phoneCode(phone) }, token);
  assert.equal(me.body.phone, phone);
  assert.equal((await post('/v1/vehicles', vehicle, token)).status, 201);
});
test('email sign-in, wrong passwords and the limit on tries', async () => {
  const email = 'brian@example.com';
  await signUp(email);
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).body.user.email, email);
  const wrong = await post('/v1/auth/email/sign-in', { email, password: 'not this one' });
  const unknown = await post('/v1/auth/email/sign-in', { email: 'nobody@example.com', password: PASSWORD });
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body], 'does not reveal which emails have accounts');
  for (let i = 0; i < 8; i++) await post('/v1/auth/email/sign-in', { email, password: 'not this one' });
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).status, 429);
});
test('signing up again with a used email changes nothing and tells the owner', async () => {
  const email = 'carol@example.com';
  await signUp(email); await skipWait();
  assert.equal((await post('/v1/auth/email/sign-up', { email })).status, 200);
  assert.equal(await api.emailCode(email, /already have/), '', 'no code is sent');
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).status, 200);
});
test('password reset ends every other session and the old password', async () => {
  const email = 'dan@example.com', first = (await signUp(email)).body; await skipWait();
  await post('/v1/auth/recovery/request', { email, purpose: 'password' });
  const code = await api.emailCode(email, /Reset/);
  const r = await post('/v1/auth/recovery/password', { email, code, password: 'a new password 7' });
  assert.equal(r.status, 200);
  assert.equal((await api.call('GET', '/v1/me', undefined, first.accessToken)).status, 401, 'old access token stops at once');
  assert.equal((await post('/v1/auth/refresh', { refreshToken: first.refreshToken })).status, 401);
  assert.equal((await api.call('GET', '/v1/me', undefined, r.body.accessToken)).status, 200);
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).status, 400);
  assert.equal((await post('/v1/auth/recovery/password', { email, code, password: 'third password 9' })).status, 400, 'a code works once');
});
test('lost phone number: sign in by email, then change the number', async () => {
  const u = await api.signIn('+254712111002'), email = 'esther@example.com';
  await put('/v1/me', { fullName: 'Esther', acceptPrivacy: true }, u.token);
  await post('/v1/me/email/request', { email }, u.token);
  const added = await put('/v1/me/email', { email, code: await api.emailCode(email, /Confirm/) }, u.token);
  assert.equal(added.body.email, email); await skipWait();
  await post('/v1/auth/recovery/request', { email, purpose: 'sign-in' });
  const back = await post('/v1/auth/recovery/sign-in', { email, code: await api.emailCode(email, /code/) });
  assert.equal(back.body.user.id, u.id);
  const phone = '+254712111003', changed = await put('/v1/me/phone', { phone, code: await phoneCode(phone) }, back.body.accessToken);
  assert.equal(changed.body.phone, phone);
  assert.ok(api.messages.some((m) => m.phone === '+254712111002' && m.text.includes('changed')), 'the old number is told');
  assert.notEqual((await api.signIn('+254712111002')).id, u.id, 'the old number no longer opens this account');
});
test('recovery never creates an account and does not reveal unknown emails', async () => {
  const email = 'nobody2@example.com';
  assert.equal((await post('/v1/auth/recovery/request', { email, purpose: 'sign-in' })).status, 200);
  await skipWait();
  await post('/v1/auth/email/sign-up', { email });
  const code = await api.emailCode(email, /code/);
  assert.equal((await post('/v1/auth/recovery/sign-in', { email, code })).status, 400);
  assert.equal((await api.one('SELECT count(*)::int AS n FROM users WHERE email = $1', [email])).n, 0);
});
test('new email sign-up with a phone that already books joins that account', async () => {
  const old = await api.customer(), email = 'faith@example.com';
  const fresh = (await signUp(email)).body;
  const r = await put('/v1/me/phone', { phone: old.phone, code: await phoneCode(old.phone) }, fresh.accessToken);
  assert.deepEqual([r.status, r.body.id, r.body.email], [200, old.id, email]);
  assert.equal((await api.call('GET', '/v1/vehicles', undefined, r.body.tokens.accessToken)).body.items.length, 1);
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).body.user.id, old.id);
  const third = (await signUp('grace@example.com')).body;
  assert.equal((await put('/v1/me/phone', { phone: old.phone, code: await phoneCode(old.phone) }, third.accessToken)).body.error.code, 'PHONE_TAKEN');
});
test('suspended accounts are refused by email too; codes and passwords are not stored readable', async () => {
  const email = 'henry@example.com', u = (await signUp(email)).body; await skipWait();
  await post('/v1/auth/recovery/request', { email, purpose: 'password' });
  const code = await api.emailCode(email, /Reset/);
  const stored = JSON.stringify((await api.pool.query('SELECT identifier, value FROM auth_verifications')).rows) + JSON.stringify((await api.pool.query('SELECT password FROM auth_accounts')).rows);
  assert.ok(!stored.includes(`"${code}`) && !stored.includes(PASSWORD));
  await api.pool.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [u.user.id]);
  assert.equal((await post('/v1/auth/email/sign-in', { email, password: PASSWORD })).body.error.code, 'ACCOUNT_SUSPENDED');
  assert.equal((await api.one('SELECT count(*)::int AS n FROM auth_sessions WHERE user_id = $1', [u.user.id])).n, 1, 'only the sign-up session, none for the refused try');
});
test('Google: new accounts add a name and phone, known emails open the same account, fakes are refused', async () => {
  const token = (o: object, end = 'genuine') => ['{"alg":"RS256"}', JSON.stringify({ sub: 'g1', email: 'irene@example.com', email_verified: true, name: 'Irene Achieng', ...o })].map((x) => Buffer.from(x).toString('base64url')).join('.') + `.${end}`;
  const google = (idToken: string) => post('/v1/auth/google', { idToken });
  for (const t of [token({}, 'forged'), token({ email_verified: false }), 'nonsense']) assert.equal((await google(t)).body.error.code, 'GOOGLE_FAILED');
  assert.equal((await api.one("SELECT count(*)::int AS n FROM users WHERE email = 'irene@example.com'")).n, 0);
  const first = (await google(token({}))).body;
  assert.deepEqual([first.user.email, first.user.fullName, first.user.suggestedName, first.user.phone], ['irene@example.com', null, 'Irene Achieng', null]);
  assert.equal((await google(token({}))).body.user.id, first.user.id);
  const known = (await signUp('jane@example.com')).body;
  assert.equal((await google(token({ sub: 'g2', email: 'jane@example.com' }))).body.user.id, known.user.id);
  const old = await api.customer();
  const joined = await put('/v1/me/phone', { phone: old.phone, code: await phoneCode(old.phone) }, first.accessToken);
  assert.equal(joined.body.id, old.id);
  assert.equal((await google(token({}))).body.user.id, old.id, 'Google still opens the joined account');
});
test('Better Auth routes are not public without the dashboard key', async () => {
  assert.equal((await post('/api/auth/sign-in/email', { email: 'asha@example.com', password: PASSWORD })).status, 404);
  assert.equal((await api.call('GET', '/api/auth/dash/config')).status, 404);
});
