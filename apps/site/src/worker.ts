import { type Env, areaPath, byArea, reviews, support, vehicles, wash, washPath, washes } from './api.ts';
import { SCRIPT } from './film.ts';
import { holidayOn, nairobiDay } from './holidays.ts';
import { SERVICE_PATHS, about, app, contact, help, how, service, services } from './more.ts';
import { SITE, areaPage, broken, directory, home, missing, owners, washPage } from './pages.ts';

interface Waiter { waitUntil(p: Promise<unknown>): void }
const FRESH = 300;
const HEADERS = {
  'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'strict-transport-security': 'max-age=31536000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  // One small script, for the film on the home page. Any other is refused.
  'content-security-policy': "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; img-src 'self' https://media.washout.online https://media.aventorgo.xyz; font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const reply = (body: string, status = 200, type?: string) => new Response(body, { status, headers: { ...HEADERS, ...(type && { 'content-type': type }), 'cache-control': status === 200 ? `public, max-age=${FRESH}` : 'no-store', ...(status === 503 && { 'retry-after': '60' }) } });
const moved = (path: string) => new Response(null, { status: 301, headers: { location: SITE + path, 'cache-control': 'public, max-age=3600' } });
const PLAIN = { '/how-it-works': how, '/services': services, '/app': app, '/help': help, '/contact': contact, '/about': about };
let allowed: Promise<string> | undefined;
/** The fingerprint browsers use to recognise the one script that may run. */
const fingerprint = () => (allowed ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(SCRIPT)).then((d) => `sha256-${btoa(String.fromCharCode(...new Uint8Array(d)))}`));
const or = <T>(p: Promise<T>, other: T) => p.catch(() => other);

async function write(path: string, env: Env): Promise<Response> {
  const phone = or(support(env), null);
  if (path === '/') return reply(home(await or(washes(env), []), await phone, holidayOn(env.TODAY ?? nairobiDay())));
  if (path === '/for-car-washes') return reply(owners(await phone));
  if (Object.hasOwn(PLAIN, path)) return reply(PLAIN[path as keyof typeof PLAIN](await phone));
  if (SERVICE_PATHS.includes(path)) return reply(service(path.split('/')[2]!, await or(washes(env), []), await phone)!);
  if (path === '/robots.txt') return reply(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`, 200, 'text/plain; charset=utf-8');
  if (path === '/sitemap.xml') {
    const all = await washes(env), pages = ['/', ...Object.keys(PLAIN), ...SERVICE_PATHS, '/for-car-washes', '/car-washes', ...byArea(all).map(([a]) => areaPath(a)), ...all.map(washPath)];
    return reply(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`, 200, 'application/xml; charset=utf-8');
  }
  if (path === '/car-washes') return reply(directory(await washes(env), await phone));
  const [, area, place] = /^\/car-washes\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(path) ?? [];
  if (!area) return reply(missing(), 404);
  const all = await washes(env);
  if (!place) { const found = byArea(all).find(([a]) => areaPath(a) === path); return found ? reply(areaPage(found[0], found[1], await phone)) : reply(missing(), 404); }
  const id = /-([0-9a-f]{8})$/.exec(place)?.[1], known = id && all.find((w) => w.id.startsWith(id));
  if (!known) return reply(missing(), 404);
  if (washPath(known) !== path) return moved(washPath(known));
  const [full, names, said] = await Promise.all([wash(env, known.id), vehicles(env), known.reviewCount ? or(reviews(env, known.id), null) : null]);
  return full ? reply(washPage(full, names, await phone, said)) : reply(missing(), 404);
}

/** iPhones only play a film they can ask for in parts, which the static files do not offer. */
async function part(req: Request, env: Env): Promise<Response> {
  const whole = await env.ASSETS.fetch(new Request(req.url)), [, a = '', b = ''] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [], headers = new Headers(whole.headers);
  headers.set('accept-ranges', 'bytes');
  if (!whole.ok || (!a && !b)) return new Response(req.method === 'HEAD' ? null : whole.body, { status: whole.status, headers });
  const body = await whole.arrayBuffer(), size = body.byteLength, from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  headers.set('content-range', `bytes ${from}-${to}/${size}`); headers.set('content-length', String(to - from + 1));
  return new Response(req.method === 'HEAD' ? null : body.slice(from, to + 1), { status: 206, headers });
}

export default {
  async fetch(req: Request, env: Env, ctx: Waiter): Promise<Response> {
    const url = new URL(req.url), path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') || '/' : '/';
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    if (path.startsWith('/video/')) return part(req, env);
    // One address for each page: no www, no trailing slash.
    if (url.hostname.startsWith('www.') || path !== url.pathname) return moved(path + url.search);
    // Kept apart for each release, so a new one shows at once.
    const cache = (globalThis.caches as unknown as { default?: Cache } | undefined)?.default, key = `${SITE}${path}?release=${env.RELEASE?.id ?? ''}`, kept = await cache?.match(key);
    // People always get the newest page. Only our own copy is kept for a few minutes.
    const send = (r: Response) => { const out = new Response(r.body, r); if (r.ok) out.headers.set('cache-control', 'private, no-cache'); return out; };
    if (kept) return send(kept);
    try {
      const made = await write(path, env);
      if (path === '/') made.headers.set('content-security-policy', `${HEADERS['content-security-policy']}; script-src '${await fingerprint()}'`);
      if (made.ok && cache) ctx.waitUntil(cache.put(key, made.clone()));
      return send(made);
    } catch (e) {
      console.error(path, e);
      return reply(broken(), 503);
    }
  },
};
