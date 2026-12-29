import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeKenyanPhone } from '../src/lib/phone.ts';
import { startApi } from './helper.ts';

const api = await startApi();

test('Kenyan phone formats', () => {
  for (const p of ['0712 345 678', '+254712345678', '254712345678', '712-345-678']) assert.equal(normalizeKenyanPhone(p), '+254712345678');
  assert.equal(normalizeKenyanPhone('0112345678'), '+254112345678');
  for (const p of ['0812345678', '071234567', '+1712345678', '']) assert.equal(normalizeKenyanPhone(p), null);
});
test('sign in, complete profile, refresh once, reuse ends the session', async () => {
  const u = await api.signIn('+254712345678');
  assert.match(api.messages.at(-1)!.text, /WashOut/);
  assert.equal((await api.call('PUT', '/v1/me', { fullName: 'Asha' }, u.token)).body.error.code, 'PRIVACY_REQUIRED');
  assert.equal((await api.call('PUT', '/v1/me', { fullName: 'Asha', acceptPrivacy: true }, u.token)).body.fullName, 'Asha');
  const next = await api.call('POST', '/v1/auth/refresh', { refreshToken: u.refresh });
  assert.equal(next.status, 200);
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: u.refresh })).status, 401);
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: next.body.refreshToken })).status, 401);
});
test('codes are single use, limited to 5 tries and expire', async () => {
  const phone = '+254712000001';
  const verify = (code: string) => api.call('POST', '/v1/auth/otp/verify', { phone, code });
  await api.call('POST', '/v1/auth/otp/request', { phone });
  const code = api.lastCode(), wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await verify(wrong)).status, 400);
  assert.equal((await verify(code)).status, 400, 'correct code is refused after 5 wrong tries');

  const other = '+254712000002';
  await api.call('POST', '/v1/auth/otp/request', { phone: other });
  const c2 = api.lastCode();
  const both = await Promise.all([1, 2].map(() => api.call('POST', '/v1/auth/otp/verify', { phone: other, code: c2 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);

  const third = '+254712000003';
  await api.call('POST', '/v1/auth/otp/request', { phone: third });
  const before = api.clock.now;
  api.clock.now = new Date(before.getTime() + 6 * 60_000);
  assert.equal((await api.call('POST', '/v1/auth/otp/verify', { phone: third, code: api.lastCode() })).status, 400);
  api.clock.now = before;
});
test('resending too soon is limited, and codes are never stored readable', async () => {
  const phone = '+254712000004';
  assert.equal((await api.call('POST', '/v1/auth/otp/request', { phone })).status, 200);
  assert.equal((await api.call('POST', '/v1/auth/otp/request', { phone })).status, 429);
  const { rows } = await api.pool.query('SELECT code_hash FROM otp_codes WHERE phone = $1', [phone]);
  assert.ok(!rows[0].code_hash.includes(api.lastCode()));
});
test('SMS failure is reported; suspended and signed-out users are refused', async () => {
  api.state.smsFails = true;
  assert.equal((await api.call('POST', '/v1/auth/otp/request', { phone: '+254712000005' })).body.error.code, 'SMS_FAILED');
  api.state.smsFails = false;
  assert.equal((await api.call('GET', '/v1/vehicles')).status, 401);
  const u = await api.signIn();
  await api.pool.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [u.id]);
  assert.equal((await api.call('GET', '/v1/vehicles', undefined, u.token)).status, 401);
});
