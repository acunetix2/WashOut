import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MON_8, MON_9, at, startApi } from './helper.ts';

const api = await startApi();
type Person = Awaited<ReturnType<typeof api.customer>>;
/** Books and takes the wash all the way to collected. */
async function wash(c: Person, p: Awaited<ReturnType<typeof api.addProvider>>, staff: { token: string }, when: string, extra: object = {}) {
  const b = await api.book(c, p, when, extra);
  assert.equal(b.status, 201, JSON.stringify(b.body));
  for (const status of ['vehicle_received', 'washing', 'completed', 'ready_for_collection', 'collected']) assert.equal((await api.call('POST', `/v1/business/bookings/${b.body.id}/status`, { status }, staff.token)).status, 200);
  return b.body.id as string;
}

test('only a finished wash can be reviewed, by its own customer, and the score follows', async () => {
  const p = await api.addProvider({ bays: 3 }), c = await api.customer(), d = await api.customer(), owner = await api.addStaff(p.businessId, 'owner'), desk = await api.addStaff(p.businessId, 'front_desk');
  await api.call('PUT', '/v1/me', { fullName: 'Asha Wanjiru Kamau', acceptPrivacy: true }, c.token);
  const open = (await api.book(c, p, MON_9)).body.id, done = await wash(c, p, owner, MON_8), other = await wash(d, p, owner, MON_8);
  const say = (id: string, who: { token: string }, body: object) => api.call('PUT', `/v1/bookings/${id}/review`, body, who.token);
  assert.equal((await say(open, c, { stars: 5 })).body.error.code, 'NOT_FINISHED');
  assert.equal((await say(done, d, { stars: 1 })).status, 404, 'someone else’s booking');
  assert.equal((await say(done, c, { stars: 6 })).status, 400);
  assert.equal((await say(done, c, { stars: 3, comment: 'Fine' })).status, 200);
  assert.equal((await say(done, c, { stars: 5, comment: 'Spotless' })).body.stars, 5, 'changed, not added twice');
  await say(other, d, { stars: 4 });
  const seen = (await api.call('GET', `/v1/providers/${p.id}/reviews`)).body;
  assert.deepEqual([seen.average, seen.total, seen.counts], [4.5, 2, [0, 0, 0, 1, 1]]);
  const mine = seen.items.find((x: any) => x.comment === 'Spotless');
  assert.equal(mine.name, 'Asha W.'); assert.ok(!JSON.stringify(seen).includes(c.phone) && !JSON.stringify(seen).includes('Kamau'));
  const listed = (await api.call('GET', '/v1/providers?sort=rating')).body.items.find((x: any) => x.id === p.id);
  assert.deepEqual([listed.rating, listed.reviewCount], [4.5, 2]);
  // The car wash answers; then the review is settled.
  assert.equal((await api.call('PUT', `/v1/business/reviews/${done}/reply`, { reply: 'Thank you' }, desk.token)).status, 403);
  const stranger = await api.addStaff((await api.addProvider()).businessId, 'owner');
  assert.equal((await api.call('PUT', `/v1/business/reviews/${done}/reply`, { reply: 'Mine now' }, stranger.token)).status, 404);
  assert.equal((await api.call('PUT', `/v1/business/reviews/${done}/reply`, { reply: 'Thank you' }, owner.token)).status, 200);
  assert.equal((await say(done, c, { stars: 1 })).body.error.code, 'REVIEW_LOCKED');
  assert.deepEqual((await api.call('GET', `/v1/bookings/${done}`, undefined, c.token)).body.review, { stars: 5, comment: 'Spotless', reply: 'Thank you' });
  assert.equal((await api.call('GET', `/v1/business/${p.businessId}/reviews`, undefined, owner.token)).body.items.length, 2);
  // WashOut hides one. It stops counting, and the reason is kept.
  const admin = await api.signIn(); await api.pool.query(`UPDATE users SET platform_role = 'support' WHERE id = $1`, [admin.id]);
  const hide = (hidden: boolean, reason = 'Insulting') => api.call('POST', `/v1/admin/reviews/${other}/visibility`, { hidden, reason }, admin.token);
  assert.equal((await api.call('POST', `/v1/admin/reviews/${other}/visibility`, { hidden: true, reason: 'x' }, owner.token)).status, 404);
  assert.equal((await hide(true)).status, 204); assert.equal((await hide(true)).status, 409);
  assert.equal((await api.call('GET', `/v1/providers/${p.id}/reviews`)).body.average, 5);
  assert.equal((await api.call('GET', '/v1/admin/reviews?show=hidden', undefined, admin.token)).body.total, 1);
  assert.equal((await api.one(`SELECT reason FROM audit_logs WHERE action = 'review.hidden'`)).reason, 'Insulting');
  // Deleting the account takes the words and the name away, and leaves the stars.
  await api.pool.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [open]);
  await api.pool.query(`DELETE FROM rate_limits WHERE key LIKE 'otp-gap:%'`);
  assert.equal((await api.call('POST', '/v1/me/delete/request', {}, c.token)).status, 200);
  assert.equal((await api.call('POST', '/v1/me/delete', { code: api.lastCode(c.phone) }, c.token)).status, 204);
  const left = (await api.call('GET', `/v1/providers/${p.id}/reviews`)).body.items[0];
  assert.deepEqual([left.stars, left.comment, left.name], [5, null, 'Customer']);
});

test('favourites belong to one customer, and only visible car washes can be added', async () => {
  const p = await api.addProvider({ name: 'Fav Wash' }), hidden = await api.addProvider({ status: 'draft' }), c = await api.customer(), d = await api.customer();
  for (let i = 0; i < 2; i++) assert.equal((await api.call('PUT', `/v1/favourites/${p.id}`, {}, c.token)).status, 204);
  assert.equal((await api.call('PUT', `/v1/favourites/${hidden.id}`, {}, c.token)).status, 404);
  const names = async (who: { token: string }) => (await api.call('GET', '/v1/favourites', undefined, who.token)).body.items.map((x: any) => x.name);
  assert.deepEqual([await names(c), await names(d)], [['Fav Wash'], []]);
  await api.call('DELETE', `/v1/favourites/${p.id}`, undefined, c.token); assert.deepEqual(await names(c), []);
  assert.equal((await api.call('GET', '/v1/favourites')).status, 401);
});

test('stamps: the free wash is earned, taken once even when raced, and comes back if cancelled', async () => {
  const p = await api.addProvider({ bays: 6 }), c = await api.customer(), owner = await api.addStaff(p.businessId, 'owner'), manager = await api.addStaff(p.businessId, 'manager');
  await wash(c, p, owner, MON_8); // Before the card existed, so it does not count.
  const set = (loyalty: object | null, who = owner) => api.call('PUT', `/v1/business/${p.businessId}/loyalty`, { loyalty }, who.token);
  api.clock.now = new Date(api.clock.now.getTime() + 60_000);
  assert.equal((await set({ every: 2, maxKes: 300 }, manager)).status, 403);
  assert.equal((await set({ every: 1, maxKes: 300 })).status, 400);
  assert.deepEqual((await set({ every: 2, maxKes: 300 })).body.loyalty, { every: 2, maxKes: 300 });
  const card = async () => { const x = (await api.call('GET', `/v1/providers/${p.id}/loyalty`, undefined, c.token)).body.card; return [x.stamps, x.freeWashes]; };
  assert.deepEqual(await card(), [0, 0]);
  const free = (when: string, expectedTotalKes = 50) => api.book(c, p, when, { useReward: true, expectedTotalKes });
  await wash(c, p, owner, MON_8); assert.deepEqual(await card(), [1, 0]);
  assert.equal((await free(MON_9)).body.error.code, 'NO_REWARD');
  assert.ok(!api.messages.at(-1)!.text.includes('free wash'));
  await wash(c, p, owner, MON_8); assert.deepEqual(await card(), [0, 1]);
  assert.match(api.messages.at(-1)!.text, /earned a free wash, worth up to KES 300/);
  assert.equal((await free(MON_9, 0)).body.error.code, 'PRICE_CHANGED', 'the free wash covers 300 of 350');
  const raced = await Promise.all([free(MON_9), free(at('10:00')), free(at('11:00'))]);
  const won = raced.filter((x) => x.status === 201); assert.equal(won.length, 1);
  assert.deepEqual([won[0]!.body.totalKes, won[0]!.body.rewardKes], [50, 300]); assert.deepEqual(await card(), [0, 0]);
  await api.call('POST', `/v1/bookings/${won[0]!.body.id}/cancel`, {}, c.token); assert.deepEqual(await card(), [0, 1]);
  await set({ every: 2, maxKes: 1000 });
  const id = await wash(c, p, owner, MON_9, { useReward: true, expectedTotalKes: 0 });
  assert.deepEqual(await card(), [0, 0], 'a free wash earns no stamp');
  assert.equal((await api.call('GET', `/v1/bookings/${id}`, undefined, c.token)).body.payInApp, false);
  assert.deepEqual((await api.call('GET', '/v1/loyalty', undefined, c.token)).body.items.map((x: any) => x.name), ['Test Wash']);
  assert.equal((await set(null)).body.loyalty, null); assert.deepEqual((await api.call('GET', '/v1/loyalty', undefined, c.token)).body.items, []);
});
