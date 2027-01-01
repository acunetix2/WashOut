// Walks the money pages in a real browser: what WashOut charges, where a car wash is paid, its plan and its payments. Paystack is a pretend one.
import { number, small, wait, walk } from './harness.mjs';

await walk({ folder: 'payments', port: 4125, sitePort: 5197, paystack: true }, async (t) => {
  const { db, run, problems, call, signIn } = t, { page } = await t.visitor(), snap = (id, p = page) => t.snap(p, id), one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const click = (n, o = {}) => page.getByRole('button', { name: n, exact: true, ...o }).last().click(), heading = (n) => page.getByRole('heading', { name: n }).last().waitFor(), closed = () => page.locator('dialog').waitFor({ state: 'detached' });
  const join = async (p, name, phone) => { await p.goto('/create-account'); await p.getByLabel('Your name').fill(name); await p.getByLabel('Phone number or email').fill(phone); await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Create account' }).click(); await p.getByLabel('6-digit code').fill(await t.codeFor(phone)); await p.getByRole('heading', { name: 'Put your car wash on WashOut' }).waitFor(); };

  // The WashOut admin sets the prices
  const boss = number(), { page: a, ctx } = await t.visitor(); await join(a, 'Wanjiku Admin', boss); await run('src/db/admin.ts', boss); await a.goto('/admin/controls');
  await a.getByRole('switch', { name: /Customers can pay in the app/ }).click({ force: true }); await a.getByText('Customers can pay in the app: on').waitFor();
  await a.getByLabel('Starter commission').fill('45'); await a.getByRole('button', { name: 'Save plans' }).click(); await a.getByText('Use 30 or less.').waitFor();
  await a.getByLabel('Starter commission').fill('3'); await a.getByLabel('Growth price a month').fill('1500'); await a.getByLabel('Pro price a month').fill('3500'); await a.getByRole('button', { name: 'Save plans' }).click(); await a.getByText('Plans saved').waitFor();
  await a.waitForTimeout(4200); await a.getByRole('button', { name: 'Save plans' }).scrollIntoViewIfNeeded(); await snap('01-charges', a);

  // A car wash with an owner
  const owner = number(); await join(page, 'Amina Otieno', owner);
  const uid = (await one('SELECT id FROM users WHERE phone = $1', [owner])).id, saloon = (await one(`SELECT id FROM vehicle_categories WHERE name = 'Saloon'`)).id;
  const biz = (await one(`INSERT INTO businesses (name, contact_name, phone, status) VALUES ('Riverside Auto Spa', 'Amina Otieno', $1, 'approved') RETURNING id`, [owner])).id; await db.query(`INSERT INTO business_staff (business_id, user_id, role) VALUES ($1, $2, 'owner')`, [biz, uid]);
  const loc = (await one(`INSERT INTO business_locations (business_id, name, area, address, lat, lng, cancel_cutoff_minutes) VALUES ($1, 'Riverside', 'Riverside', 'Riverside Drive', -1.27, 36.79, 60) RETURNING id`, [biz])).id;
  for (let d = 0; d < 7; d++) await db.query(`INSERT INTO location_hours VALUES ($1, $2, '00:00', '23:45')`, [loc, d]);
  await db.query(`INSERT INTO wash_bays (location_id, name) VALUES ($1, 'Bay 1'), ($1, 'Bay 2'), ($1, 'Bay 3')`, [loc]);
  const service = (await one(`INSERT INTO services (business_id, kind, name, inclusions, duration_minutes) VALUES ($1, 'exterior', 'Exterior wash', 'Foam and rinse', 30) RETURNING id`, [biz])).id; await db.query('INSERT INTO service_prices VALUES ($1, $2, $3, 350)', [service, loc, saloon]);

  await page.goto('/payments'); await page.getByText('Tell us where to pay you').waitFor(); await page.getByText('No payments yet').waitFor(); await snap('02-empty');
  await click('Add payout details', {}); await heading("Where you're paid"); await db.query('DELETE FROM rate_limits'); await click('Add payout details'); await snap('03-choose');
  await page.getByText('Bank account', { exact: true }).click(); await page.getByLabel('Bank', { exact: true }).selectOption({ label: 'Equity Bank' }); await snap('04-bank'); await page.getByText('M-Pesa till', { exact: true }).click();
  await page.getByLabel('Till number').fill('12'); await click('Send code'); await page.getByText('It has 5 to 8 digits.').waitFor(); await page.getByLabel('Till number').fill('5247247');
  let mark = t.log.length; await click('Send code'); await heading('Enter the code to confirm'); await snap('05-code');
  const code = await wait(() => t.log.slice(mark).match(/code is (\d{6})/)?.[1], 'payout code'); await page.getByLabel('6-digit code').fill(code); await page.getByText('Payout details saved').waitFor(); await closed(); await wait(() => /now paid to M-Pesa till ending 247/.test(t.log), 'SMS to the owner'); await page.waitForTimeout(4200); await snap('06-payout');

  // Three customers pay, and one of them cancels
  const paid = [];
  for (const [fullName, registration] of [['Brian Kamau', 'KDL 123A'], ['Njeri Wambui', 'KDK 482C'], ['Hassan Ali', 'KCZ 907T']]) {
    const token = await signIn(number()); await call('PUT', '/me', { fullName, acceptPrivacy: true }, token);
    const v = await call('POST', '/vehicles', { registration, make: 'Toyota', model: 'Corolla', categoryId: saloon }, token), date = new Date(Date.now() + 27 * 3600_000).toISOString().slice(0, 10);
    const slot = (await call('GET', `/providers/${loc}/slots?date=${date}&vehicleId=${v.id}&serviceIds=${service}`, undefined, token)).slots.filter((s) => s.available).at(-1);
    const b = await call('POST', '/bookings', { providerId: loc, vehicleId: v.id, serviceIds: [service], startsAt: slot.startsAt, expectedTotalKes: 350, requestKey: crypto.randomUUID() }, token);
    paid.push({ token, b: b.id, p: (await call('POST', `/bookings/${b.id}/pay`, { method: paid.length === 1 ? 'card' : 'mpesa', phone: '0712345678', expectedKes: 350 }, token)).id });
  }
  for (const x of paid) await wait(async () => (await call('GET', `/payments/${x.p}`, undefined, x.token)).status === 'paid', 'payment');
  await call('POST', `/bookings/${paid[0].b}/cancel`, {}, paid[0].token);
  await click('Payments', { exact: true }); await page.getByText('Being refunded').waitFor(); await page.getByText('KES 334.25').first().waitFor(); await snap('07-payments');

  // The monthly plan
  await click('Your plan'); await heading('Starter'); await snap('08-plan'); await click('Choose Growth'); await snap('09-plan-pay'); await click('Pay KES 1,500'); await closed(); await page.getByText('Check your phone').waitFor(); await snap('10-plan-waiting');
  await page.getByText(/Paid until/).waitFor({ timeout: 15_000 }); await page.getByText('Plan payments').waitFor(); await snap('11-plan-active');
  await click('Move to Pro'); await page.getByText(/for the days of Growth you haven't used/).waitFor(); await snap('11b-move-up'); await page.keyboard.press('Escape'); await closed();
  await db.query(`UPDATE plan_payments SET ends_at = now() + interval '3 days'`); await page.goto('/payments'); await page.getByText('Your Growth plan ends on').waitFor(); await snap('12-ending');

  // A manager sees the payments, but cannot change where the money goes
  const helper = number(), { page: m } = await t.visitor(small); await join(m, 'Peter Manager', helper); await db.query(`INSERT INTO business_staff (business_id, user_id, role) SELECT $1, id, 'manager' FROM users WHERE phone = $2`, [biz, helper]);
  await m.goto('/payments?tab=payout'); await m.getByText('••• 247').waitFor(); await m.waitForTimeout(400); await t.picture(m, '13-manager-phone'); if (await m.getByRole('button', { name: 'Change payout details' }).count()) problems.push('a manager can change payout details');
  await a.goto('/admin/audit'); await a.getByText('Now M-Pesa till, ending 247').waitFor(); await a.getByText('Starter commission (%): 0 to 3').waitFor(); await snap('14-audit', a); await ctx.close();
});
