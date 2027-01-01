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

test('search: every chosen service, what is on site, open now and the lowest score', async () => {
  const a = await api.addProvider({ name: 'Carpet King' }), b = await api.addProvider({ name: 'Plain Wash' });
  await api.pool.query(`UPDATE business_locations SET area = 'Searchville' WHERE id IN ($1, $2)`, [a.id, b.id]);
  const owner = await api.addStaff(a.businessId, 'owner');
  const add = async (kind: string, priceKes: number) => {
    const r = await api.call('POST', `/v1/business/${a.businessId}/services`, { kind, name: kind, inclusions: 'All of it', durationMinutes: 30, active: true, prices: [{ locationId: a.id, categoryId: api.saloon, priceKes }] }, owner.token);
    assert.ok(r.status < 300, JSON.stringify(r.body));
  };
  await add('carpet', 2500); await add('mats', 100);
  const find = async (q: string) => (await api.call('GET', `/v1/providers?area=Searchville&${q}`)).body.items;
  const names = async (q: string) => (await find(q)).map((x: any) => x.name);
  assert.deepEqual(await names(''), ['Carpet King', 'Plain Wash']);
  assert.deepEqual(await names('services=carpet,mats'), ['Carpet King']);
  assert.deepEqual(await names('services=carpet,engine'), [], 'it must do all of them');
  const [hit] = await find('service=carpet'); assert.equal(hit.fromPriceKes, 2500, 'the price shown is for what was searched'); assert.ok(hit.kinds.includes('mats'));
  assert.equal((await api.call('GET', '/v1/providers?services=carpet,nonsense')).status, 400);
  const loc = (await api.call('GET', `/v1/business/${a.businessId}`, undefined, owner.token)).body.locations[0];
  const put = (amenities: string[]) => api.call('PUT', `/v1/business/locations/${a.id}`, { ...loc, amenities }, owner.token);
  assert.equal((await put(['helipad'])).status, 400); assert.equal((await put(['shop', 'wifi'])).status, 200);
  assert.deepEqual(await names('amenities=shop'), ['Carpet King']); assert.deepEqual(await names('amenities=shop,cafe'), []);
  await api.call('PUT', `/v1/business/locations/${a.id}`, { ...loc, amenities: undefined }, owner.token); assert.deepEqual(await names('amenities=shop'), ['Carpet King'], 'older portals leave them alone');
  assert.deepEqual(await names('minRating=4'), [], 'nobody has a score yet');
  await api.pool.query(`UPDATE location_hours SET opens = '00:00', closes = '23:59' WHERE location_id = $1`, [b.id]); await api.pool.query('DELETE FROM location_hours WHERE location_id = $1', [a.id]);
  assert.deepEqual(await names('openNow=true'), ['Plain Wash']);
});
