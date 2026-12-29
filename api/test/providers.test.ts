import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MON_8, at, startApi } from './helper.ts';

const api = await startApi();
test('search, filters, distance and opening state', async () => {
  const p = await api.addProvider({ name: 'Alpha Wash' }), c = await api.customer();
  await api.addProvider({ name: 'Beta Shine', bays: 0 });
  const names = async (q: string) => (await api.call('GET', `/v1/providers?${q}`)).body.items.map((i: any) => i.name);
  assert.deepEqual(await names(''), ['Alpha Wash', 'Beta Shine']);
  assert.deepEqual(await names('q=beta'), ['Beta Shine']);
  assert.deepEqual(await names('q=%25'), [], 'wildcards are treated as text');
  assert.deepEqual(await names('service=waxing'), []);
  assert.deepEqual(await names('maxPrice=300'), []);
  assert.deepEqual(await names('availableToday=true'), ['Alpha Wash']);
  assert.deepEqual(await names('lat=-1.29&lng=36.90&maxKm=5'), []);
  const near = (await api.call('GET', '/v1/providers?lat=-1.29&lng=36.79&maxKm=5&sort=price')).body.items[0];
  assert.equal(near.distanceKm, 1.1);
  assert.equal(near.fromPriceKes, 350);
  assert.equal(near.openNow, false);
  api.clock.now = new Date(at('08:00'));
  assert.equal((await api.call('GET', `/v1/providers/${p.id}`)).body.openNow, true);
  api.clock.now = new Date(at('06:00'));
  await api.book(c, p, MON_8);
  const slots = (await api.call('GET', `/v1/providers/${p.id}/slots?serviceIds=${p.exterior}`)).body.slots;
  assert.deepEqual(slots.slice(0, 3).map((s: any) => s.available), [false, false, true]);
  assert.equal((await api.call('GET', '/v1/providers/not-an-id')).status, 400);
});
