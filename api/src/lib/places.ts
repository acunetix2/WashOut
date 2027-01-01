import { z } from 'zod';

/** A place in Kenya, ready for the location form. */
export interface Place { title: string; line: string; area: string; address: string; lat: number; lng: number }
type Fetch = typeof fetch;

// OpenStreetMap data, searched with Photon. Unlike Google's, its positions may be kept for good.
const PHOTON = 'https://photon.komoot.io', KENYA = { west: 33.8, south: -4.9, east: 42, north: 5.1 };
const text = z.string().optional();
const answer = z.object({ features: z.array(z.object({
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
  properties: z.object({ type: text, countrycode: text, name: text, housenumber: text, street: text, locality: text, district: text, city: text, county: text, state: text }),
})) });
type Found = z.infer<typeof answer>['features'][number];

const AREAS = ['city', 'district', 'locality', 'county', 'state', 'other'];
const plain = (s?: string) => s?.replace(/ (sub-?location|location|division|ward|sub-?county|county|town)$/i, '').trim();
const join = (parts: (string | undefined)[]) => [...new Set(parts.filter(Boolean))].join(', ');
function describe({ geometry, properties: p }: Found): Place {
  const town = plain(p.locality) ?? plain(p.district) ?? plain(p.city) ?? plain(p.county) ?? plain(p.state) ?? '', isArea = AREAS.includes(p.type ?? '') && !!p.name;
  const title = p.name ?? join([p.street, p.housenumber]), area = isArea ? plain(p.name)! : town;
  return { title: title || area, line: join([p.street, town, plain(p.city), plain(p.state)].filter((x) => x !== title)), area: area.slice(0, 60), address: (isArea ? '' : join([p.name, p.street, plain(p.city)])).slice(0, 160), lat: geometry.coordinates[1], lng: geometry.coordinates[0] };
}
async function photon(get: Fetch, path: string): Promise<Place[]> {
  const res = await get(PHOTON + path, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`place search answered ${res.status}`);
  const all = answer.parse(await res.json()).features.filter((f) => f.properties.countrycode === 'KE').map(describe).filter((p) => p.title);
  return all.filter((p, i) => all.findIndex((x) => x.title === p.title && x.line === p.line) === i).slice(0, 6);
}
export const searchPlaces = (get: Fetch, q: string) => photon(get, `/api/?${new URLSearchParams({ q, limit: '12', lang: 'en', bbox: `${KENYA.west},${KENYA.south},${KENYA.east},${KENYA.north}` })}`);
/** What is at a position. The position stays exactly as given, and an outage only leaves the names empty. */
export async function placeAt(get: Fetch, lat: number, lng: number): Promise<Place> {
  const [near] = await photon(get, `/reverse?${new URLSearchParams({ lat: String(lat), lon: String(lng), limit: '1', lang: 'en' })}`).catch(() => []);
  return { ...(near ?? { title: '', line: '', area: '', address: '' }), lat, lng };
}

/** Reads a position from "-1.29, 36.78" or from a full Google Maps link. */
export function readPosition(given: string): { lat: number; lng: number } | null {
  const t = decode(given);
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) ?? /[?&](?:q|ll|query|destination)=(?:loc:)?\s*(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/.exec(t) ?? /\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/.exec(t)
    ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) ?? /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(t);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}
const decode = (s: string) => decodeSafe(s.replace(/%(?![\da-f]{2})/gi, '%25'));
const decodeSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

const isShort = (u: URL) => u.protocol === 'https:' && !u.port && (u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps/')));
const isGoogle = (u: URL) => /^(www\.|maps\.)?google\.(com|co\.ke)$/.test(u.hostname);
/** The full link behind a Google Maps link. Only Google's own short addresses are ever opened, never one a visitor made up. */
async function unfold(get: Fetch, link: string): Promise<URL | null> {
  let u = URL.parse(link);
  for (let hops = 0; u && isShort(u) && hops < 4; hops++) {
    const res = await get(u.href, { redirect: 'manual', signal: AbortSignal.timeout(6000) }), next = res.headers.get('location');
    await res.body?.cancel();
    u = next ? URL.parse(next, u) : null;
  }
  return u && isGoogle(u) ? u : null;
}
/** `exact` means the position came from the link or numbers themselves, so there is nothing to choose. */
export async function findPlaces(get: Fetch, q: string): Promise<{ exact: boolean; items: Place[] }> {
  const typed = /^https?:/i.test(q) ? null : readPosition(q), exact = async (at: { lat: number; lng: number }) => ({ exact: true, items: [await placeAt(get, at.lat, at.lng)] });
  if (typed) return exact(typed);
  // Google's Share button adds the place's name in front of the link.
  const link = /https?:\/\/\S+/i.exec(q)?.[0];
  if (!link) return { exact: false, items: await searchPlaces(get, q) };
  const full = await unfold(get, link), at = full && readPosition(full.href);
  if (at) return exact(at);
  // Links shared from a phone may hold only a name and address.
  const name = full && (/\/place\/([^/]+)/.exec(full.pathname)?.[1] ?? full.searchParams.get('q')), words = name && decode(name.replace(/\+/g, ' ')).slice(0, 120);
  if (!words) return { exact: false, items: [] };
  const items = await searchPlaces(get, words), rest = words.split(',').slice(1).join(',').trim();
  return { exact: false, items: items.length || rest.length < 3 ? items : await searchPlaces(get, rest) };
}
