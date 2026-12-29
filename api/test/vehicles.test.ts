import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MON_8, startApi } from './helper.ts';

const api = await startApi();
const add = (token: string, registration: string, isPrimary = false) =>
  api.call('POST', '/v1/vehicles', { registration, make: 'Toyota', model: 'Corolla', categoryId: api.saloon, isPrimary }, token);

test('add, format, duplicate, primary and remove', async () => {
  const u = await api.signIn();
  const a = await add(u.token, 'kdl123a');
  assert.equal(a.body.registration, 'KDL 123A');
  assert.equal(a.body.isPrimary, true, 'first vehicle becomes primary');
  assert.equal((await add(u.token, 'KDL 123A')).body.error.code, 'VEHICLE_EXISTS');
  const b = await add(u.token, 'KDC 456B', true);
  const list = (await api.call('GET', '/v1/vehicles', undefined, u.token)).body.items;
  assert.deepEqual(list.map((v: any) => [v.registration, v.isPrimary]), [['KDC 456B', true], ['KDL 123A', false]]);
  assert.equal((await api.call('DELETE', `/v1/vehicles/${b.body.id}`, undefined, u.token)).status, 204);
  assert.equal((await api.call('GET', '/v1/vehicles', undefined, u.token)).body.items[0].isPrimary, true);
});
test('customers cannot touch or book with another customer’s vehicle', async () => {
  const a = await api.customer(), b = await api.customer(), p = await api.addProvider();
  assert.equal((await api.call('DELETE', `/v1/vehicles/${a.vehicleId}`, undefined, b.token)).status, 404);
  assert.equal((await api.call('PUT', `/v1/vehicles/${a.vehicleId}`, { registration: 'KAA 111A', make: 'x', model: 'x', categoryId: api.saloon }, b.token)).status, 404);
  assert.equal((await api.book({ ...b, vehicleId: a.vehicleId }, p, MON_8)).status, 404);
});
test('a vehicle with an active booking cannot be removed', async () => {
  const c = await api.customer(), p = await api.addProvider();
  assert.equal((await api.book(c, p, MON_8)).status, 201);
  assert.equal((await api.call('DELETE', `/v1/vehicles/${c.vehicleId}`, undefined, c.token)).body.error.code, 'VEHICLE_IN_USE');
});
