import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import pg from 'pg';
import type { Deps } from '../src/lib/context.ts';
import { createApp } from '../src/app.ts';
import { toFetch } from '../src/lib/fetchHandler.ts';
import { localStorage } from '../src/lib/storage.ts';
import { migrate } from '../src/db/migrate.ts';

const base = process.env.TEST_DATABASE_URL ?? 'postgres://washout:washout_local@127.0.0.1:5442/washout';

/** A real API on its own throwaway database, with a controllable clock and captured SMS. */
export async function startApi(now = '2027-01-04T06:00:00+03:00', more: Partial<Deps> = {}) {
  const name = `washout_test_${randomBytes(5).toString('hex')}`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  // Throwaway data: skip waiting for the disk on every commit. Locks and constraints behave the same.
  await admin.query(`ALTER DATABASE ${name} SET synchronous_commit = off`);
  const url = new URL(base); url.pathname = `/${name}`;
  const log = console.log; console.log = () => {};
  await migrate(url.href);
  console.log = log;
  const pool = new pg.Pool({ connectionString: url.href, max: 20 });
  // Dropping the database below can close a connection that is still finishing. Any other error still fails the test.
  let ending = false;
  pool.on('error', (e: Error & { code?: string }) => { if (!(ending && e.code === '57P01')) throw e; });
  const clock = { now: new Date(now) };
  const messages: { phone: string; text: string }[] = [];
  const emails: { to: string; subject: string; text: string }[] = [];
  const state = { smsFails: false };
  const deps: Deps = {
    storage: localStorage, google: { clientIds: ['test'], verifyIdToken: async (t) => t.endsWith('.genuine') },
    pool, now: () => clock.now, authSecret: randomBytes(32).toString('hex'), proxySecret: 'p'.repeat(32),
    quiet: true,
    email: async (to, subject, text) => { emails.push({ to, subject, text }); },
    sms: async (phone, text) => { if (state.smsFails) throw new Error('down'); messages.push({ phone, text }); },
    ...more,
  };
  const app = createApp(deps);
  // TEST_FETCH=1 sends every call through the adapter the Neon Function uses.
  const viaFetch = process.env.TEST_FETCH ? toFetch(app) : null;
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  after(async () => {
    ending = true;
    server.close(); server.closeAllConnections();
    viaFetch?.close();
    await pool.end();
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`); await admin.end();
  });

  const call = async (method: string, path: string, body?: unknown, token?: string, extra: Record<string, string> = {}) => {
    const res = await (viaFetch ? (url: string, o: RequestInit) => viaFetch.fetch(new Request(url, o)) : fetch)(origin + path, {
      method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const lastCode = (phone?: string) =>
    /code is (\d{6})/.exec(messages.findLast((m) => m.text.includes('code is') && (!phone || m.phone === phone))!.text)![1]!;
  /** Emails are sent after the reply, so wait for the next one. */
  const emailCode = async (to: string, subject: RegExp) => {
    for (let i = 0; i < 200; i++) {
      const at = emails.findIndex((m) => m.to === to && subject.test(m.subject));
      if (at >= 0) return /code is (\d{6})/.exec(emails.splice(at, 1)[0]!.text)?.[1] ?? '';
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`no email to ${to}`);
  };
  let n = 10_000_000;
  const signIn = async (phone = `+2547${++n}`) => {
    await call('POST', '/v1/auth/otp/request', { phone });
    const r = await call('POST', '/v1/auth/otp/verify', { phone, code: lastCode(phone) });
    return { token: r.body.accessToken as string, refresh: r.body.refreshToken as string, id: r.body.user.id as string, phone };
  };
  /** Moves the clock. Access tokens last 15 minutes, so everyone still acting gets a new one, as the apps do. */
  const moveClock = async (to: string, ...people: { token: string; refresh: string }[]) => {
    clock.now = new Date(to);
    for (const u of people) {
      const r = await call('POST', '/v1/auth/refresh', { refreshToken: u.refresh });
      u.token = r.body.accessToken; u.refresh = r.body.refreshToken;
    }
  };
  const one = async (sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0];

  const saloon = (await one(`SELECT id FROM vehicle_categories WHERE name = 'Saloon'`)).id as string;
  const addProvider = async (o: { bays?: number; mode?: string; cutoff?: number | null; status?: string; name?: string } = {}) => {
    const biz = (await one(`INSERT INTO businesses (name, contact_name, phone, status) VALUES ($1,'Owner','+254700000009',$2) RETURNING id`,
      [o.name ?? 'Test Wash', o.status ?? 'approved'])).id;
    const id = (await one(
      `INSERT INTO business_locations (business_id, name, area, address, lat, lng, confirmation_mode, cancel_cutoff_minutes, reschedule_cutoff_minutes)
       VALUES ($1,'Main','Kilimani','Road',-1.29,36.78,$2,$3,$3) RETURNING id`, [biz, o.mode ?? 'instant', o.cutoff === undefined ? 60 : o.cutoff])).id as string;
    // Open Monday to Saturday, 8:00 to 12:00.
    for (let d = 1; d <= 6; d++) await pool.query(`INSERT INTO location_hours VALUES ($1,$2,'08:00','12:00')`, [id, d]);
    for (let i = 1; i <= (o.bays ?? 1); i++) await pool.query('INSERT INTO wash_bays (location_id, name) VALUES ($1,$2)', [id, `Bay ${i}`]);
    const service = async (kind: string, minutes: number, price: number) => {
      const s = (await one('INSERT INTO services (business_id, kind, name, inclusions, duration_minutes) VALUES ($1,$2,$2,$2,$3) RETURNING id', [biz, kind, minutes])).id;
      await pool.query('INSERT INTO service_prices VALUES ($1,$2,$3,$4)', [s, id, saloon, price]);
      return s as string;
    };
    return { id, businessId: biz as string, exterior: await service('exterior', 60, 350), interior: await service('interior', 30, 500) };
  };
  const addStaff = async (businessId: string, role: string) => {
    const u = await signIn();
    await pool.query('INSERT INTO business_staff (business_id, user_id, role) VALUES ($1,$2,$3)', [businessId, u.id, role]);
    return u;
  };
  let plate = 100;
  const customer = async () => {
    const u = await signIn();
    const v = await call('POST', '/v1/vehicles', { registration: `KDL ${++plate}A`, make: 'Toyota', model: 'Corolla', categoryId: saloon }, u.token);
    return { ...u, vehicleId: v.body.id as string };
  };
  const book = (c: { token: string; vehicleId: string }, p: { id: string; exterior: string }, startsAt: string, extra: object = {}) =>
    call('POST', '/v1/bookings', { providerId: p.id, vehicleId: c.vehicleId, serviceIds: [p.exterior], startsAt, expectedTotalKes: 350, requestKey: randomUUID(), ...extra }, c.token);
  return { origin, moveClock, call, pool, name, deps, one, clock, messages, emails, emailCode, state, lastCode, signIn, saloon, addProvider, addStaff, customer, book };
}
export const MON_8 = '2027-01-04T08:00:00+03:00';
export const MON_9 = '2027-01-04T09:00:00+03:00';
export const at = (time: string, date = '2027-01-04') => `${date}T${time}:00+03:00`;
