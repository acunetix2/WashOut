import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { paystack } from '../src/lib/paystack.ts';
import { forgetSettings } from '../src/lib/settings.ts';
import { MON_8, MON_9, startApi } from './helper.ts';
import { KEY, bank, pretend } from './pretendPaystack.ts';

const start = (key: string) => startApi(undefined, { payments: paystack({ secretKey: key, fetch: pretend }), publicUrl: 'https://api.example.org' });
const api = await start(KEY);
type Api = typeof api;
const controls = async (a: Api, value: object) => {
  await a.pool.query(`INSERT INTO settings (key, value) VALUES ('platform', $1) ON CONFLICT (key) DO UPDATE SET value = settings.value || excluded.value`, [{ paymentsOpen: true, ...value }]);
  forgetSettings(a.deps);
};
await controls(api, { commissionPercent: 7.5, growthPlanKes: 1500, growthPercent: 1, proPlanKes: 2500 });

const shop = async (a: Api = api) => { const p = await a.addProvider(); return { ...p, owner: await a.addStaff(p.businessId, 'owner') }; };
type Shop = Awaited<ReturnType<typeof shop>>;
const setPayout = async (p: Shop, body: object, a: Api = api) => {
  await a.pool.query(`DELETE FROM rate_limits WHERE key LIKE 'otp%'`);
  const asked = await a.call('POST', `/v1/business/${p.businessId}/payout/code`, body, p.owner.token);
  return asked.status !== 200 ? asked : a.call('PUT', `/v1/business/${p.businessId}/payout`, { ...body, code: a.lastCode(p.owner.phone) }, p.owner.token);
};
const TILL = { kind: 'till', accountNumber: '247247' };
const signed = (a: Api, key: string, reference: string) => {
  const body = { event: 'charge.success', data: { reference } };
  return a.call('POST', '/v1/payments/webhook', body, undefined, { 'x-paystack-signature': createHmac('sha512', key).update(JSON.stringify(body)).digest('hex') });
};
const pay = async (p: Shop, at = MON_8, a: Api = api, method = 'mpesa') => {
  const c = await a.customer(), b = await a.book(c, p, at); assert.equal(b.status, 201);
  return { c, booking: b.body, r: await a.call('POST', `/v1/bookings/${b.body.id}/pay`, { method, phone: '0712345678', expectedKes: 350 }, c.token) };
};
const money = (p: Shop, token = p.owner.token) => api.call('GET', `/v1/business/${p.businessId}/money`, undefined, token);
const plan = (p: Shop, extra: object = {}, token = p.owner.token) => api.call('POST', `/v1/business/${p.businessId}/plan`, { plan: 'pro', method: 'mpesa', phone: '0712345678', expectedKes: 2500, ...extra }, token);
const paid = async (reference: string) => { Object.assign(bank.charges.get(reference), { status: 'success', fees: 525 }); assert.equal((await signed(api, KEY, reference)).status, 200); };

test('payout details need the owner and a fresh code, and the owner is told', async () => {
  const p = await shop(), manager = await api.addStaff(p.businessId, 'manager'), desk = await api.addStaff(p.businessId, 'front_desk'), path = `/v1/business/${p.businessId}`;
  assert.equal((await api.call('PUT', `${path}/payout`, { ...TILL, code: '000000' }, p.owner.token)).body.error.code, 'WRONG_CODE');
  assert.equal((await api.call('POST', `${path}/payout/code`, TILL, manager.token)).status, 403);
  assert.equal((await api.call('PUT', `${path}/payout`, { ...TILL, code: '123456' }, manager.token)).status, 403);
  assert.equal((await api.call('GET', `${path}/money`, undefined, desk.token)).status, 403);
  assert.equal((await api.call('GET', `${path}/money`, undefined, (await shop()).owner.token)).status, 404);
  const done = await setPayout(p, { kind: 'mpesa', accountNumber: '0712 345 678' });
  assert.equal(done.status, 200);
  assert.deepEqual([done.body.payout.kind, done.body.payout.accountNumber], ['mpesa', '0712345678']);
  assert.deepEqual([bank.accounts.at(-1).settlement_bank, bank.accounts.at(-1).account_number], ['MPESA', '0712345678']);
  assert.match(api.messages.findLast((m) => m.phone === p.owner.phone)!.text, /Test Wash is now paid to M-Pesa ending 678\. If this was not you/);
  const seen = await money(p, manager.token);
  assert.equal(seen.body.payout.accountNumber, '••• 678', 'managers do not see the whole number');
  const log = await api.one(`SELECT details FROM audit_logs WHERE action = 'business.payout_changed' AND target_id = $1`, [p.businessId]);
  assert.deepEqual(log.details, { to: 'M-Pesa', ending: '678' });
});
test('banks come from Paystack, and an account it refuses changes nothing', async () => {
  const p = await shop();
  assert.deepEqual((await api.call('GET', `/v1/business/${p.businessId}/banks`, undefined, p.owner.token)).body.items.map((b: { name: string }) => b.name), ['Absa Bank Kenya Plc', 'Equity Bank']);
  assert.equal((await setPayout(p, { kind: 'bank', bankCode: '68', accountNumber: '0123456789012' })).body.payout.bankName, 'Equity Bank');
  assert.equal((await setPayout(p, { kind: 'bank', bankCode: 'NOPE', accountNumber: '0123456789012' })).status, 400);
  assert.equal((await setPayout(p, { kind: 'till', accountNumber: '12ab' })).status, 400);
  bank.refuse = 'Account details are invalid';
  const no = await setPayout(p, TILL); bank.refuse = '';
  assert.equal(no.body.error.code, 'PAYOUT_REFUSED');
  assert.equal((await money(p)).body.payout.bankName, 'Equity Bank');
});
test('each payment is shared at the commission of the moment, and the owner sees every part', async () => {
  const p = await shop(); await setPayout(p, TILL);
  const code = (await api.one('SELECT subaccount_code FROM payout_accounts WHERE business_id = $1', [p.businessId])).subaccount_code;
  const one = await pay(p), sent = bank.charges.get(one.r.body.reference).sent;
  assert.deepEqual([sent.subaccount, sent.transaction_charge, sent.bearer], [code, 2625, 'subaccount'], '7.5% of KES 350 is KES 26.25');
  await controls(api, { commissionPercent: 20 });
  await paid(one.r.body.reference);
  await controls(api, { commissionPercent: 7.5 });
  const list = (await api.call('GET', `/v1/business/${p.businessId}/payments`, undefined, p.owner.token)).body;
  assert.deepEqual([list.total, list.items[0].commissionCents, list.items[0].feeCents, list.items[0].yoursCents, list.items[0].direct], [1, 2625, 525, 31850, true]);
  assert.deepEqual(list.month, { yoursCents: 31850, paidKes: 350, commissionCents: 2625, feeCents: 525 });
  const card = await pay(p, MON_9, api, 'card');
  assert.equal(bank.charges.get(card.r.body.reference).sent.transaction_charge, 2625);
  const cash = await pay(await shop(), MON_9, api, 'cash');
  assert.equal((await api.one('SELECT commission_cents AS n FROM payments WHERE id = $1', [cash.r.body.id])).n, 0, 'no commission on washes paid at the car wash');
});
test('a monthly plan removes the commission, renews without a gap, and ends by itself', async () => {
  const p = await shop(), manager = await api.addStaff(p.businessId, 'manager'); await setPayout(p, TILL);
  assert.equal((await plan(p, {}, manager.token)).status, 403);
  assert.equal((await plan(p, { expectedKes: 100 })).body.error.code, 'PRICE_CHANGED');
  const [a, b] = await Promise.all([plan(p), plan(p)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201], 'two taps are one payment');
  const first = (await money(p)).body.plans[0].reference as string, sent = bank.charges.get(first).sent;
  assert.deepEqual([sent.amount, sent.subaccount], [250_000, undefined], 'the plan is paid to WashOut');
  assert.equal((await money(p)).body.planEndsAt, null);
  await paid(first); await paid(first);
  assert.equal((await money(p)).body.planEndsAt, '2027-02-04T03:00:00.000Z', 'one month, though Paystack said it twice');
  assert.equal(bank.charges.get((await pay(p)).r.body.reference).sent.transaction_charge, 0);
  assert.deepEqual((await money(p)).body.offers.map((o: any) => [o.plan, o.open]), [['growth', false], ['pro', false]]);
  assert.equal((await plan(p)).body.error.code, 'ALREADY_PAID');

  await api.moveClock('2027-01-30T09:00:00+03:00', p.owner);
  assert.equal((await plan(p, { method: 'card' })).status, 201);
  const second = (await money(p)).body.plans[0];
  assert.match(second.checkoutUrl, /^https:\/\/checkout\.paystack\.com\//);
  await paid(second.reference);
  assert.equal((await money(p)).body.planEndsAt, '2027-03-04T03:00:00.000Z', 'the days left are kept');
  // Sign-ins last 30 days, so step there in two moves.
  await api.moveClock('2027-02-20T06:00:00+03:00', p.owner); await api.moveClock('2027-03-05T06:00:00+03:00', p.owner);
  assert.equal((await money(p)).body.planEndsAt, null);
  assert.equal(bank.charges.get((await pay(p, '2027-03-06T08:00:00+03:00')).r.body.reference).sent.transaction_charge, 2625, 'commission is back');
  await controls(api, { proPlanKes: null });
  assert.equal((await plan(p)).body.error.code, 'NO_PLAN');
  await api.moveClock('2027-01-04T06:00:00+03:00');
});
test('Growth lowers the commission, keeps its terms, and moving up to Pro takes off the unused days', async () => {
  await controls(api, { commissionPercent: 7.5, growthPlanKes: 1500, growthPercent: 1, proPlanKes: 2500 });
  const p = await shop(); await setPayout(p, TILL);
  const charge = async (at: string) => bank.charges.get((await pay(p, at)).r.body.reference).sent.transaction_charge, latest = async () => (await money(p)).body.plans[0].reference as string;
  assert.equal((await plan(p, { plan: 'gold' })).status, 400);
  assert.equal((await plan(p, { plan: 'growth', expectedKes: 1500 })).status, 201);
  const first = await latest(); await paid(first);
  let m = (await money(p)).body;
  assert.deepEqual(m.plan, { plan: 'growth', percent: 1, endsAt: '2027-02-04T03:00:00.000Z', next: null });
  await controls(api, { growthPercent: 5 });
  assert.equal(await charge(MON_8), 350, 'a month already paid keeps its 1%');
  await controls(api, { growthPercent: 1 });

  await api.moveClock('2027-01-14T06:00:00+03:00', p.owner);
  m = (await money(p)).body;
  // 21 of 31 days are left: 1,500 x 21 / 31 is 1,016.
  assert.deepEqual(m.offers.map((o: any) => [o.plan, o.payKes, o.open, o.startsAt]), [['growth', 1500, true, '2027-02-04T03:00:00.000Z'], ['pro', 1484, true, null]]);
  assert.equal((await plan(p)).body.error.code, 'PRICE_CHANGED', 'never the full price by mistake');
  assert.equal((await plan(p, { expectedKes: 1484 })).status, 201);
  assert.equal((await money(p)).body.plan.plan, 'growth', 'nothing changes until it is paid');
  const second = await latest(); await paid(second); await paid(second); await paid(first);
  m = (await money(p)).body;
  assert.deepEqual([m.plan, m.planEndsAt], [{ plan: 'pro', percent: 0, endsAt: '2027-02-14T03:00:00.000Z', next: null }, '2027-02-14T03:00:00.000Z']);
  assert.equal(await charge('2027-01-15T08:00:00+03:00'), 0);

  // Moving down waits for the end of Pro.
  await api.moveClock('2027-02-01T06:00:00+03:00', p.owner);
  assert.equal((await plan(p, { plan: 'growth', expectedKes: 1500 })).status, 201); await paid(await latest());
  m = (await money(p)).body;
  assert.deepEqual([m.plan, m.planEndsAt], [{ plan: 'pro', percent: 0, endsAt: '2027-02-14T03:00:00.000Z', next: 'growth' }, '2027-03-14T03:00:00.000Z']);
  await api.moveClock('2027-02-15T06:00:00+03:00', p.owner);
  assert.equal((await money(p)).body.plan.plan, 'growth');
  assert.equal(await charge('2027-02-16T08:00:00+03:00'), 350);
  await api.moveClock('2027-01-04T06:00:00+03:00');
});
test('with real money, a car wash that cannot be paid takes no payments, and test details do not count', async () => {
  const live = await start('sk_live_pretend'); await controls(live, {});
  const p = await shop(live);
  await live.pool.query(`INSERT INTO payout_accounts VALUES ($1, true, 'till', 'MPTILL', 'M-Pesa till', '247247', 'ACCT_test', $2, now())`, [p.businessId, p.owner.id]);
  const no = await pay(p, MON_8, live);
  assert.equal(no.booking.payInApp, false);
  assert.equal(no.r.body.error.code, 'CANNOT_PAY');
  assert.equal((await setPayout(p, TILL, live)).status, 200);
  const yes = await pay(p, MON_9, live);
  assert.deepEqual([yes.booking.payInApp, yes.r.status], [true, 201]);
  Object.assign(bank.charges.get(yes.r.body.reference), { status: 'success' }); await signed(live, 'sk_live_pretend', yes.r.body.reference);
  assert.match(live.messages.findLast((m) => m.phone === yes.c.phone)!.text, /Thank you\.$/, 'nothing about a test');
});
test('an admin sets the commission and the plan price, within limits', async () => {
  const boss = await api.signIn(); await api.pool.query(`UPDATE users SET platform_role = 'admin' WHERE id = $1`, [boss.id]);
  const put = (b: object) => api.call('PUT', '/v1/admin/controls', b, boss.token);
  assert.deepEqual([(await put({ commissionPercent: 31 })).status, (await put({ commissionPercent: 5.3 })).status, (await put({ proPlanKes: 5 })).status], [400, 400, 400]);
  const ok = (await put({ commissionPercent: 5.5, proPlanKes: 3000 })).body.settings;
  assert.deepEqual([ok.commissionPercent, ok.proPlanKes], [5.5, 3000]);
});
test('collecting a vehicle thanks the customer once', async () => {
  const p = await shop(), c = await api.customer(), b = await api.book(c, p, MON_8);
  for (const status of ['vehicle_received', 'washing', 'completed', 'ready_for_collection', 'collected']) assert.equal((await api.call('POST', `/v1/business/bookings/${b.body.id}/status`, { status }, p.owner.token)).status, 200);
  assert.equal(api.messages.filter((m) => m.phone === c.phone && m.text === 'WashOut: Thank you for washing with Test Wash. See you again soon.').length, 1);
});
test('deleting the owner removes the payout details', async () => {
  const p = await shop(); await setPayout(p, TILL);
  await api.pool.query(`DELETE FROM rate_limits WHERE key LIKE 'otp%'`);
  await api.call('POST', '/v1/me/delete/request', {}, p.owner.token);
  assert.equal((await api.call('POST', '/v1/me/delete', { code: api.lastCode(p.owner.phone) }, p.owner.token)).status, 204);
  assert.equal(await api.one('SELECT 1 FROM payout_accounts WHERE business_id = $1', [p.businessId]), undefined);
});

test("WashOut's own income is its commission and plans, and refunds or test money stay out", async () => {
  const a = await start(KEY); await controls(a, { commissionPercent: 7.5, growthPlanKes: 1500, growthPercent: 1, proPlanKes: 2500 });
  const person = async (role: string) => { const u = await a.signIn(); await a.pool.query('UPDATE users SET platform_role = $2 WHERE id = $1', [u.id, role]); return u; };
  const finance = await person('finance'), support = await person('support'), get = (path: string, by = finance) => a.call('GET', `/v1/admin/${path}`, undefined, by.token);
  const p = await shop(a); await setPayout(p, TILL, a);
  const first = await pay(p, MON_8, a), second = await pay(p, MON_9, a);
  for (const x of [first, second]) { Object.assign(bank.charges.get(x.r.body.reference), { status: 'success', fees: 525 }); await signed(a, KEY, x.r.body.reference); }
  assert.equal((await a.call('POST', `/v1/business/${p.businessId}/plan`, { plan: 'pro', method: 'mpesa', phone: '0712345678', expectedKes: 2500 }, p.owner.token)).status, 201);
  const bought = (await a.one('SELECT reference FROM plan_payments')).reference as string;
  Object.assign(bank.charges.get(bought), { status: 'success', fees: 3750 }); await signed(a, KEY, bought);

  let f = (await get('finance?days=7')).body;
  assert.deepEqual([f.now.commissionCents, f.now.paidKes, f.now.payments, f.now.planKes, f.now.planFeeCents, f.now.incomeCents], [5250, 700, 2, 2500, 3750, 5250 + 250_000 - 3750]);
  assert.equal(f.before.incomeCents, 0); assert.equal(f.days.length, 7);
  assert.equal(f.days.reduce((n: number, d: any) => n + d.commissionCents + d.planCents, 0), f.now.incomeCents, 'the days add up to the total');
  assert.deepEqual([f.top[0].id, f.top[0].paidKes, f.plans[0].id, f.plans[0].plan], [p.businessId, 700, p.businessId, 'pro']);

  await a.pool.query(`UPDATE payments SET status = 'refunded', refund_started_at = paid_at, refunded_at = paid_at WHERE reference = $1`, [second.r.body.reference]);
  f = (await get('finance?days=7')).body;
  assert.deepEqual([f.now.commissionCents, f.now.refundedKes, f.now.refunds, f.refunds[0].registration], [2625, 350, 1, second.booking.registration]);
  await a.pool.query('UPDATE payments SET test = NOT test');
  assert.equal((await get('finance?days=7')).body.now.payments, 0, 'test money is never mixed with real money');
  await a.pool.query('UPDATE payments SET test = NOT test');
  assert.equal((await get('finance?days=8')).status, 400);
  assert.equal((await get('finance', support)).status, 403);

  const perf = (by = finance) => get(`businesses/${p.businessId}/performance`, by).then((x) => x.body);
  assert.deepEqual((await perf()).money, { paidKes: 350, commissionCents: 2625 });
  assert.deepEqual([(await perf(support)).money, (await perf(support)).payoutReady], [null, true]);
});
