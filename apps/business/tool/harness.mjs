// Shared by the walkthroughs: a real API on a throwaway database, the built portal, and a browser that saves pictures and looks for layout problems.
// Needs `npm run db:up` and Microsoft Edge or Chrome. Your own data is not touched.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

export const root = new URL('../../../', import.meta.url), wide = { width: 1360, height: 860 }, small = { width: 390, height: 844 };
const api = new URL('api/', root), pg = createRequire(new URL('package.json', api))('pg'), base = 'postgres://washout:washout_local@127.0.0.1:5442/washout';
export const file = (u) => u.pathname.replace(/^\/(\w:)/, '$1');
export const wait = async (f, what, seconds = 15) => { for (let i = 0; i < seconds * 10; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`timed out: ${what}`); };
export const number = () => `+2547${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** Runs one walkthrough. Each has its own database, ports and copy of the site, so two can run side by side. */
export async function walk({ folder, port, sitePort, paystack }, steps) {
  const name = `washout_portal_${randomBytes(4).toString('hex')}`, url = base.replace(/washout$/, name), origin = `http://127.0.0.1:${port}`, out = new URL(`screenshots/${folder}/`, root), site = await mkdtemp(join(tmpdir(), 'washout-site-'));
  const problems = [], env = { ...process.env, NODE_ENV: 'development', DATABASE_URL: url, AUTH_SECRET: randomBytes(32).toString('hex'), PORT: String(port), PUBLIC_URL: origin, SMS_PROVIDER: 'console', EMAIL_PROVIDER: 'console', BETTER_AUTH_API_KEY: '', PAYSTACK_SECRET_KEY: paystack ? 'sk_test_pretend' : '', PAYSTACK_WEBHOOK_SECRET: '' };
  const run = (...a) => new Promise((ok, no) => { let t = ''; const p = spawn(process.execPath, a, { cwd: api, env }); p.stdout.on('data', (d) => { t += d; }); p.stderr.on('data', (d) => { t += d; }); p.on('exit', (c) => (c ? no(new Error(t)) : ok(t))); });
  const admin = new pg.Client({ connectionString: base }); await admin.connect(); await admin.query(`CREATE DATABASE ${name}`);
  const t = { origin, out, problems, run, log: '', shots: 0, db: null, browser: null, cleanup: [] };
  let server, vite;
  /** A signed-out visitor in a new browser window. Page errors count as problems. */
  t.visitor = async (viewport = wide) => {
    const ctx = await t.browser.newContext({ viewport, baseURL: `http://localhost:${sitePort}`, deviceScaleFactor: 1 }), page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/401|409|400/.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`); });
    return { ctx, page };
  };
  t.picture = async (page, id) => { await page.screenshot({ path: file(new URL(`${id}.png`, out)) }); t.shots++; };
  /** A picture at desktop and phone size, plus checks for sideways scrolling and small touch targets. */
  t.snap = async (page, id) => {
    for (const [size, tag] of [[wide, ''], [small, '-phone']]) {
      await page.setViewportSize(size); await page.waitForTimeout(450);
      // Thumbs need 40 pixels. A mouse needs 24 (WCAG 2.2), and the desk view keeps to 30.
      const bad = await page.evaluate((least) => {
        const list = [], modal = [...document.querySelectorAll('dialog[open]')].at(-1), el = modal ?? document.querySelector('main') ?? document.body;
        if (el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1) list.push('scrolls sideways');
        for (const b of el.querySelectorAll('button, .field input:not([type=checkbox]), .field select')) { const r = b.getBoundingClientRect(); if (r.width && r.height < least) list.push(`small target: ${b.textContent || b.ariaLabel} ${Math.round(r.height)}px`); }
        const p = [...el.querySelectorAll('.btn.primary')].filter((x) => x.getBoundingClientRect().width && (modal || !x.closest('dialog')));
        if (p.length > 1) list.push(`${p.length} primary buttons`);
        return list;
      }, size === small ? 40 : 30);
      bad.forEach((b) => problems.push(`${id}${tag}: ${b}`));
      await t.picture(page, `${id}${tag}`);
    }
    await page.setViewportSize(wide);
  };
  t.codeFor = (p) => wait(() => t.log.split('\n').findLast((l) => l.includes(p) && /code is \d{6}/.test(l))?.match(/code is (\d{6})/)[1], `code for ${p}`);
  /** Calls the API as an app would. */
  t.call = async (method, path, body, token) => { const r = await fetch(`${origin}/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); const j = r.status === 204 ? null : await r.json(); if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`); return j; };
  t.signIn = async (p) => { await t.call('POST', '/auth/otp/request', { phone: p }); return (await t.call('POST', '/auth/otp/verify', { phone: p, code: await t.codeFor(p) })).accessToken; };
  try {
    await mkdir(out, { recursive: true });
    const config = { root: file(new URL('..', import.meta.url)), logLevel: 'error', build: { outDir: site, emptyOutDir: true } };
    await Promise.all([run('src/db/migrate.ts'), build(config)]);
    t.db = new pg.Client({ connectionString: url }); await t.db.connect();
    server = spawn(process.execPath, [...(paystack ? ['--import', new URL('pretend-paystack.mjs', import.meta.url).href] : []), 'src/server.ts'], { cwd: api, env });
    server.stdout.on('data', (d) => { t.log += d; }); server.stderr.on('data', (d) => { t.log += d; });
    await wait(() => fetch(`${origin}/health`).then((r) => r.ok, () => false), 'API', 60);
    vite = await preview({ ...config, preview: { port: sitePort, strictPort: true, proxy: { '/v1': origin, '/media': origin } } });
    t.browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
    await steps(t);
  } catch (e) {
    problems.push(e.stack ?? String(e));
    await t.browser?.contexts()[0]?.pages()[0]?.screenshot({ path: file(new URL('failed.png', out)) }).catch(() => {});
  } finally {
    await t.browser?.close(); await vite?.close(); server?.kill(); await t.db?.end();
    for (const f of t.cleanup) await f();
    await rm(site, { recursive: true, force: true });
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`); await admin.end();
  }
  problems.push(...t.log.split('\n').filter((l) => /^\[[\da-f-]{36}\]/.test(l)));
  console.log(`${t.shots} pictures in screenshots/${folder}`);
  if (problems.length) { console.log(`${problems.length} problems:\n${problems.join('\n')}`); process.exitCode = 1; } else console.log('no problems');
}
