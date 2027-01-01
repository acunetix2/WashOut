// Opens every page of the site in a real browser, checks what search engines read, and saves pictures. It reads the live list of car washes and changes nothing.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import worker from '../src/worker.ts';

const { chromium } = createRequire(new URL('../../business/package.json', import.meta.url))('playwright-core');
const here = new URL('../', import.meta.url), out = new URL('../../screenshots/site/', here), file = (u) => decodeURIComponent(u.pathname.replace(/^\/(\w:)/, '$1'));
const TYPES = { avif: 'image/avif', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', mp4: 'video/mp4', webmanifest: 'application/manifest+json' };
const env = { API_ORIGIN: process.env.API_ORIGIN ?? 'https://api.aventorgo.xyz' }, pending = { waitUntil() {} }, problems = [], say = (path, text) => problems.push(`${path}: ${text}`);
const kept = new Map();
const open = async (path) => { const r = await worker.fetch(new Request(`https://washout.online${path}`), env, pending); return { status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() }; };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname, type = TYPES[path.split('.').pop()];
  if (type) { try { const f = await readFile(new URL(`public${path}`, here)); res.writeHead(200, { 'content-type': type }).end(f); } catch { say(path, 'file is missing'); res.writeHead(404).end(); } return; }
  const r = kept.get(path) ?? await open(path); if (r.status === 200) kept.set(path, r);
  res.writeHead(r.status, r.headers).end(r.body);
}).listen(4130);

await mkdir(out, { recursive: true });
const map = await open('/sitemap.xml'), pages = [...map.body.matchAll(/<loc>https:\/\/washout\.online(.*?)<\/loc>/g)].map((m) => m[1]);
if (map.status !== 200 || pages.length < 3) say('/sitemap.xml', `status ${map.status}, ${pages.length} pages`);
if (!/Sitemap: https:\/\/washout\.online\/sitemap\.xml/.test((await open('/robots.txt')).body)) say('/robots.txt', 'does not name the sitemap');
for (const [path, status, to] of [['/nothing', 404], ['/car-washes/nowhere', 404], ['/car-washes/', 301, '/car-washes'], ...pages.filter((p) => p.split('/').length === 4).slice(0, 1).map((p) => [p.replace(/\/[^/]+-([0-9a-f]{8})$/, '/old-name-$1'), 301, p])]) {
  const r = await open(path); if (r.status !== status || (to && r.headers.location !== `https://washout.online${to}`)) say(path, `gave ${r.status} ${r.headers.location ?? ''}`);
}
const www = await worker.fetch(new Request('https://www.washout.online/car-washes'), env, pending); if (www.headers.get('location') !== 'https://washout.online/car-washes') say('www', 'does not go to the main address');

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' }), titles = new Map(), links = new Set();
// Three pages at a time: quicker, without filling the computer.
const left = [...pages], look = async () => {
 for (let path; (path = left.shift());) {
  for (const [tag, viewport] of [['', { width: 1440, height: 900 }], ['-phone', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport }); page.on('pageerror', (e) => say(path, e.message)); page.on('console', (m) => { if (m.type() === 'error') say(path, m.text()); });
    await page.goto(`http://localhost:4130${path}`, { waitUntil: 'networkidle' });
    if (!tag) {
      const s = await page.evaluate(() => ({
        title: document.title, text: document.querySelector('meta[name=description]')?.content ?? '', canonical: document.querySelector('link[rel=canonical]')?.href, h1: document.querySelectorAll('h1').length, lang: document.documentElement.lang,
        og: ['title', 'description', 'url', 'image'].filter((p) => !document.querySelector(`meta[property="og:${p}"]`)?.content), alt: [...document.images].filter((i) => !i.alt).length, size: [...document.images].filter((i) => !i.width || !i.getAttribute('width')).length,
        facts: [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => x.textContent), links: [...document.links].map((a) => a.getAttribute('href')), ids: [...document.querySelectorAll('[id]')].map((e) => e.id),
        levels: [...document.querySelectorAll('main h1, main h2, main h3')].map((h) => Number(h.tagName[1])),
      }));
      if (s.title.length < 20 || s.title.length > 65) say(path, `title is ${s.title.length} letters: ${s.title}`);
      if (s.text.length < 70 || s.text.length > 170) say(path, `description is ${s.text.length} letters`);
      if (titles.has(s.title)) say(path, `same title as ${titles.get(s.title)}`); titles.set(s.title, path);
      if (s.canonical !== `https://washout.online${path}`) say(path, `canonical is ${s.canonical}`);
      if (s.h1 !== 1) say(path, `${s.h1} main headings`); if (s.levels.some((l, i) => i && l > s.levels[i - 1] + 1)) say(path, `heading levels skip: ${s.levels}`);
      if (s.og.length) say(path, `no og ${s.og}`); if (s.alt) say(path, `${s.alt} pictures without words`); if (s.size) say(path, `${s.size} pictures without a size`);
      if (!s.facts.length) say(path, 'nothing for search engines'); for (const f of s.facts) JSON.parse(f);
      s.links.forEach((l) => { if (l.startsWith('/')) links.add(l.split('#')[0] || '/'); if (path === '/' && l.startsWith('/#') && !s.ids.includes(l.slice(2))) say(path, `nothing at ${l}`); });
    }
    const high = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < high; y += 700) { await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y); await page.waitForTimeout(60); }
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForLoadState('networkidle');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) say(path + tag, 'scrolls sideways');
    const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.currentSrc)); if (broken.length) say(path + tag, `pictures did not load: ${broken}`);
    if (tag) { const small = await page.evaluate(() => [...document.querySelectorAll('.btn, button, .logo')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 40; }).length); if (small) say(path, `${small} small buttons`); }
    const name = (path.slice(1).replaceAll('/', '_') || 'home') + tag;
    await page.screenshot({ path: file(new URL(`${name}-top.png`, out)) }); await page.screenshot({ path: file(new URL(`${name}.png`, out)), fullPage: true });
    if (path === '/') { await page.getByRole('button', { name: 'Menu' }).click(); await page.waitForTimeout(450); await page.screenshot({ path: file(new URL(`menu${tag}.png`, out)) }); if (!await page.getByRole('link', { name: 'Find a car wash' }).first().isVisible()) say(path, 'the menu did not open'); }
    await page.close();
  }
 }
};
await Promise.all([look(), look(), look()]);
for (const l of links) if (!kept.has(l) && (await open(l)).status !== 200) say(l, 'a link goes nowhere');
await browser.close(); server.close(); server.closeAllConnections();
console.log(`${pages.length} pages: ${pages.join('  ')}`);
if (problems.length) { console.log(`${problems.length} problems:\n${problems.join('\n')}`); process.exitCode = 1; } else console.log('no problems');
