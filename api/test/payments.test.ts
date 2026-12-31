import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { paystack } from '../src/lib/paystack.ts';
import { MON_8, MON_9, startApi } from './helper.ts';
import { HOOK, KEY, bank, pretend } from './pretendPaystack.ts';

const api = await startApi(undefined, { payments: paystack({ secretKey: KEY, webhookSecret: HOOK, fetch: pretend }), publicUrl: 'https://api.example.org' });
await api.pool.query(`INSERT INTO settings (key, value) VALUES ('platform', '{"paymentsOpen":true}') ON CONFLICT (key) DO UPDATE SET value = excluded.value`);

type Person = Awaited<ReturnType<typeof api.customer>>;
const pay = (c: Person, id: string, method = 'mpesa', extra: object = {}) => api.call('POST', `/v1/bookings/${id}/pay`, { method, phone: method === 'mpesa' ? '0712345678' : undefined, expectedKes: 350, ...extra }, c.token);
const see = (c: Person, id: string) => api.call('GET', `/v1/payments/${id}`, undefined, c.token);
const pass = (seconds: number) => { api.clock.now = new Date(api.clock.now.getTime() + seconds * 1000); };
const hook = (event: string, data: object) => {
  const body = { event, data };
  return api.call('POST', '/v1/payments/webhook', body, undefined, { 'x-paystack-signature': createHmac('sha512', KEY).update(JSON.stringify(body)).digest('hex') });
};
const until = async <T>(look: () => Promise<T>, ok: (v: T) => boolean) => {
  for (let i = 0; i < 100; i++) { const v = await look(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 20)); }
  throw new Error('never happened');
};
const booked = async (at = MON_8) => { const p = await api.addProvider(), c = await api.customer(), b = await api.book(c, p, at); assert.equal(b.status, 201); return { p, c, id: b.body.id as string }; };
const cancel = (c: Person, id: string) => api.call('POST', `/v1/bookings/${id}/cancel`, {}, c.token);

test('M-Pesa: asks for the PIN once, then a signed message marks it paid', async () => {
  const { c, id } = await booked();
  const [a, b] = await Promise.all([pay(c, id), pay(c, id)]);
  assert.equal(a.body.id, b.body.id, 'two taps are one payment');
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.equal(a.body.status, 'waiting'); assert.equal(a.body.test, true);
  const sent = bank.charges.get(a.body.reference).sent;
  assert.deepEqual(sent.mobile_money, { phone: '+254712345678', provider: 'mpesa' });
  assert.equal(sent.amount, 35000);
  assert.match(sent.email, /^customer-[\da-f-]+@api\.example\.org$/);

  Object.assign(bank.charges.get(a.body.reference), { status: 'success', fees: 525 });
  const forged = await api.call('POST', '/v1/payments/webhook', { event: 'charge.success', data: { reference: a.body.reference } }, undefined, { 'x-paystack-signature': 'a'.repeat(128) });
  assert.equal(forged.status, 401);
  assert.equal((await api.one('SELECT status FROM payments WHERE id = $1', [a.body.id])).status, 'waiting');
  assert.equal((await hook('charge.success', { reference: a.body.reference })).status, 200);
  assert.equal((await hook('charge.success', { reference: a.body.reference })).status, 200, 'a repeat changes nothing');
  const texts = api.messages.filter((m) => m.phone === c.phone && /We received KES 350/.test(m.text));
  assert.equal(texts.length, 1, 'one SMS, however many times Paystack says it');
  assert.match(texts[0]!.text, /for booking WO-\d+ at Test Wash\. Thank you\. \(Test\. No money moved\.\)$/);
  const w = await api.call('GET', '/v1/wallet', undefined, c.token);
  assert.equal(w.body.open, true);
  assert.equal(w.body.items[0].status, 'paid');
  assert.equal(w.body.items[0].booking.reference.startsWith('WO-'), true);
  assert.equal((await pay(c, id, 'card')).body.id, a.body.id, 'a paid booking is not charged again');
  const other = await api.customer();
  assert.equal((await see(other, a.body.id)).status, 404);
  assert.equal((await pay(other, id)).status, 404);
});
test('a genuine message cannot mark a payment paid when Paystack says otherwise', async () => {
  const { c, id } = await booked();
  const p = (await pay(c, id)).body;
  await hook('charge.success', { reference: p.reference });
  assert.equal((await see(c, p.id)).body.status, 'waiting');
  Object.assign(bank.charges.get(p.reference), { status: 'success', amount: 100 });
  await hook('charge.success', { reference: p.reference });
  assert.equal((await see(c, p.id)).body.status, 'waiting', 'the wrong amount is not accepted');
});
test('a failed payment can be tried again, and one approved too late is sent back', async () => {
  const { c, id } = await booked();
  const first = (await pay(c, id)).body;
  pass(300);
  assert.equal((await see(c, first.id)).body.status, 'failed');
  const second = (await pay(c, id)).body;
  assert.notEqual(second.id, first.id);
  Object.assign(bank.charges.get(second.reference), { status: 'success' }); await hook('charge.success', { reference: second.reference });
  Object.assign(bank.charges.get(first.reference), { status: 'success' }); await hook('charge.success', { reference: first.reference });
  assert.equal((await see(c, second.id)).body.status, 'paid');
  assert.equal((await see(c, first.id)).body.status, 'refunding');
  await until(async () => bank.refunds.has(`refund-${first.id}`), Boolean);
  assert.equal(bank.refunds.has(`refund-${second.id}`), false);
});
test('cancelling a paid booking refunds it once, and the refund is followed to the end', async () => {
  const { c, id } = await booked(MON_9);
  const p = (await pay(c, id)).body;
  Object.assign(bank.charges.get(p.reference), { status: 'success' }); await hook('charge.success', { reference: p.reference });
  assert.equal((await cancel(c, id)).body.status, 'cancelled');
  assert.equal((await see(c, p.id)).body.status, 'refunding');
  const key = `refund-${p.id}`;
  await until(async () => bank.refunds.has(key), Boolean);
  assert.deepEqual([bank.refunds.get(key).transaction, bank.refunds.get(key).amount], [p.reference, 35000]);
  await until(() => api.one('SELECT refund_sent_at FROM payments WHERE id = $1', [p.id]), (r) => r.refund_sent_at);
  bank.refunds.get(key).status = 'processed';
  await hook('refund.processed', { transaction_reference: p.reference });
  await until(() => see(c, p.id), (r) => r.body.status === 'refunded');
  await until(async () => api.messages.filter((m) => m.phone === c.phone && /Your refund of KES 350 for booking WO-\d+ was sent/.test(m.text)).length, (n) => n === 1);
  assert.equal((await pay(c, id)).body.error.code, 'CANNOT_PAY');
});
test('a refund Paystack cannot finish is kept for a person, not lost', async () => {
  const { c, id } = await booked(MON_9);
  const p = (await pay(c, id)).body;
  Object.assign(bank.charges.get(p.reference), { status: 'success' }); await hook('charge.success', { reference: p.reference });
  bank.refunds.set(`refund-${p.id}`, { status: 'needs-attention' });
  await cancel(c, id);
  const r = await until(() => api.one('SELECT status, refund_problem FROM payments WHERE id = $1', [p.id]), (x) => x.refund_problem);
  assert.equal(r.status, 'refunding');
});
test('cards open a Paystack page, and an unfinished one can be swapped for paying on arrival', async () => {
  const { c, id } = await booked();
  const card = (await pay(c, id, 'card')).body;
  assert.match(card.checkoutUrl, /^https:\/\/checkout\.paystack\.com\//);
  assert.equal(bank.charges.get(card.reference).sent.callback_url, 'https://api.example.org/v1/payments/done');
  const cash = (await pay(c, id, 'cash')).body;
  assert.equal(cash.status, 'at_wash');
  assert.equal((await see(c, card.id)).body.status, 'failed');
  // The page was still open and the customer paid there after all.
  Object.assign(bank.charges.get(card.reference), { status: 'success' }); await hook('charge.success', { reference: card.reference });
  assert.equal((await see(c, card.id)).body.status, 'paid');
  assert.equal((await see(c, cash.id)).status, 404);
});
test('a refusal ends the payment, but a lost connection keeps waiting', async () => {
  const { c, id } = await booked();
  bank.refuse = 'Invalid phone number';
  assert.equal((await pay(c, id)).body.status, 'failed');
  bank.refuse = ''; bank.down = true;
  const p = (await pay(c, id)).body;
  bank.down = false;
  assert.equal(p.status, 'waiting');
  bank.charges.set(p.reference, { status: 'success', amount: 35000, currency: 'KES' });
  pass(10);
  assert.equal((await see(c, p.id)).body.status, 'paid');
});
test('nothing can be paid before confirmation, at an old price, or while payments are closed', async () => {
  const p = await api.addProvider({ mode: 'manual' }), c = await api.customer(), b = await api.book(c, p, MON_9);
  assert.equal((await pay(c, b.body.id)).body.error.code, 'CANNOT_PAY');
  const ok = await booked(MON_9);
  assert.equal((await pay(ok.c, ok.id, 'mpesa', { expectedKes: 300 })).body.error.code, 'PRICE_CHANGED');
  assert.equal((await pay(ok.c, ok.id, 'mpesa', { phone: undefined })).status, 400);
  const shut = await startApi();
  const x = await shut.customer(), y = await shut.book(x, await shut.addProvider(), MON_8);
  assert.equal((await shut.call('GET', '/v1/wallet', undefined, x.token)).body.open, false);
  assert.equal((await shut.call('POST', `/v1/bookings/${y.body.id}/pay`, { method: 'cash', expectedKes: 350 }, x.token)).body.error.code, 'PAYMENTS_CLOSED');
});
test('the newer Paystack signature works, and an old copy of a message is refused', () => {
  const now = 1_800_000_000, g = paystack({ secretKey: KEY, webhookSecret: HOOK, now: () => now * 1000 }), body = Buffer.from('{"a":1}');
  const sign = (t: number) => ({ 'paystack-signature': `t=${t},v1=whk_1:${createHmac('sha512', HOOK).update(`${t}.`).update(body).digest('hex')}` });
  assert.equal(g.genuine(body, sign(now)), true);
  assert.equal(g.genuine(body, sign(now - 600)), false);
  assert.equal(g.genuine(Buffer.from('{"a":2}'), sign(now)), false);
  assert.equal(g.genuine(body, {}), false);
});
