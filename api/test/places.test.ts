import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPosition } from '../src/lib/places.ts';
import { startApi } from './helper.ts';

const asked: string[] = [], links: Record<string, string> = {};
let down = false;
const spot = (name: string | undefined, more: object, lng = 37.0158, lat = -1.1059) => ({ geometry: { coordinates: [lng, lat] }, properties: { type: 'house', countrycode: 'KE', name, ...more } });
const HOTEL = spot('Senate Hotel', { street: 'Thika Road', city: 'Juja', state: 'Kiambu' });
const pretend = (async (url: string) => {
  asked.push(url);
  const u = new URL(url);
  if (u.hostname !== 'photon.komoot.io') return new Response(null, links[url] ? { status: 302, headers: { location: links[url]! } } : { status: 404 });
  if (down) return new Response('busy', { status: 503 });
  const q = u.searchParams.get('q');
  const features = u.pathname === '/reverse' || q === 'senate' ? [HOTEL, { ...HOTEL, geometry: { coordinates: [37.016, -1.1058] } }, spot('Senate', { countrycode: 'TZ' })]
    : q === 'Thika Rd, Juja' ? [spot('Thika Road', { type: 'street', locality: 'Roysambu sublocation', city: 'Nairobi', state: 'Nairobi' })]
    : q === 'juja' ? [spot('Juja', { type: 'city', county: 'Juja', state: 'Kiambu' })] : [];
  return Response.json({ features });
}) as unknown as typeof fetch;
const api = await startApi(undefined, { fetchPlaces: pretend }), me = await api.signIn();
const find = (q: string) => api.call('GET', `/v1/places?q=${encodeURIComponent(q)}`, undefined, me.token);

test('a search gives places in Kenya with the area and address ready', async () => {
  assert.equal((await api.call('GET', '/v1/places?q=senate')).status, 401);
  assert.equal((await find('ab')).status, 400);
  assert.deepEqual((await find('senate')).body, { exact: false, items: [{ title: 'Senate Hotel', line: 'Thika Road, Juja, Kiambu', area: 'Juja', address: 'Senate Hotel, Thika Road, Juja', lat: -1.1059, lng: 37.0158 }] });
  const town = (await find('juja')).body.items[0];
  assert.deepEqual([town.title, town.area, town.address], ['Juja', 'Juja', ''], 'a whole town is not an address');
});
test('links and coordinates give their own exact position', async () => {
  links['https://maps.app.goo.gl/full'] = 'https://www.google.com/maps/place/Shine/@-1.2,36.7,17z/data=!3d-1.2701!4d36.7921';
  for (const q of ['-1.2701, 36.7921', 'https://maps.app.goo.gl/full', 'My Wash https://maps.app.goo.gl/full', 'https://www.google.com/maps?q=-1.2701,36.7921', 'https://www.google.com/maps/search/-1.2701,+36.7921']) {
    const { exact, items } = (await find(q)).body;
    assert.deepEqual([exact, items[0].lat, items[0].lng, items[0].area], [true, -1.2701, 36.7921, 'Juja'], q);
  }
  assert.deepEqual(readPosition('100% Shine'), null);
});
test('a link with only a name is searched by name, then by address', async () => {
  links['https://maps.app.goo.gl/name'] = 'https://www.google.com/maps/place/Shine+Wash,+Thika+Rd,+Juja/data=!4m2!3m1!1s0x1:0x2';
  const r = (await find('https://maps.app.goo.gl/name')).body;
  assert.deepEqual([r.exact, r.items[0].title, r.items[0].area], [false, 'Thika Road', 'Roysambu']);
});
test('only Google Maps links are ever opened', async () => {
  links['https://maps.app.goo.gl/away'] = 'http://169.254.169.254/latest'; links['https://maps.app.goo.gl/loop'] = 'https://maps.app.goo.gl/loop';
  asked.length = 0;
  for (const q of ['http://127.0.0.1:5442/', 'https://example.com/@-1.2,36.7', 'https://maps.app.goo.gl.example.com/x', 'https://maps.app.goo.gl:8443/x', 'https://maps.app.goo.gl@example.com/x', 'https://maps.app.goo.gl/away', 'https://maps.app.goo.gl/loop'])
    assert.deepEqual((await find(q)).body, { exact: false, items: [] }, q);
  assert.deepEqual([...new Set(asked.map((u) => new URL(u).hostname))], ['maps.app.goo.gl']);
});
test('when the search is down, a known position still works', async () => {
  down = true;
  assert.deepEqual([(await find('senate')).status, (await find('senate')).body.error.code], [502, 'SEARCH_DOWN']);
  const at = await api.call('GET', '/v1/places/at?lat=-1.3&lng=36.8', undefined, me.token); down = false;
  assert.deepEqual(at.body, { title: '', line: '', area: '', address: '', lat: -1.3, lng: 36.8 });
});
