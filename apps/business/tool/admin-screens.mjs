// Walks the WashOut team's pages in a real browser and saves a picture of each screen. Sample businesses and bookings go straight into the throwaway database.
import { number, small, wait, walk } from './harness.mjs';

await walk({ folder: 'admin', port: 4124, sitePort: 5198, paystack: true }, async (t) => {
  const { db, run, problems, call, signIn } = t, { page } = await t.visitor(), snap = (id) => t.snap(page, id);
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const click = (n, o = {}) => page.getByRole('button', { name: n, exact: true, ...o }).last().click(), heading = (n) => page.getByRole('heading', { name: n }).last().waitFor(), go = async (n, h = n) => { await page.locator('aside').getByRole('link', { name: n, exact: true }).click(); await heading(h); };
  const closed = () => page.locator('dialog').waitFor({ state: 'detached' });
  const saloon = (await one(`SELECT id FROM vehicle_categories WHERE name = 'Saloon'`)).id;
  const business = async (name, area, status) => {
    const id = (await one(`INSERT INTO businesses (name, contact_name, phone, status, submitted_at) VALUES ($1, 'Peter Mwangi', $2, $3, now() - interval '3 hours') RETURNING id`, [name, number(), status])).id;
    const loc = (await one(`INSERT INTO business_locations (business_id, name, area, address, lat, lng) VALUES ($1, $2, $2, 'Main road', -1.29, 36.78) RETURNING id`, [id, area])).id;
    for (let d = 0; d < 7; d++) await db.query(`INSERT INTO location_hours VALUES ($1, $2, '00:00', '23:45')`, [loc, d]);
    const bay = (await one(`INSERT INTO wash_bays (location_id, name) VALUES ($1, 'Bay 1') RETURNING id`, [loc])).id;
    const service = (await one(`INSERT INTO services (business_id, kind, name, inclusions, duration_minutes) VALUES ($1, 'exterior', 'Exterior wash', 'Foam and rinse', 30) RETURNING id`, [id])).id;
    await db.query('INSERT INTO service_prices VALUES ($1, $2, $3, 400)', [service, loc, saloon]);
    return { id, loc, bay, service };
  };
  const kilimani = await business('Kilimani Shine', 'Kilimani', 'approved'); await business('Ngong Road Auto Spa and Detailing Centre', 'Ngong Road', 'submitted');

  // Customers book through the API. Older bookings are moved back in time to fill the chart.
  const plan = [['Brian Kamau', 'KDL 123A', 0], ['Njeri Wambui', 'KDK 482C', 1], ['Hassan Ali', 'KCZ 907T', 1], ['Grace Achieng', 'KDA 551Q', 3], ['Otieno Odhiambo', 'KBX 318J', 6]];
  for (const [fullName, registration, ago] of plan) {
    const token = await signIn(number()); await call('PUT', '/me', { fullName, acceptPrivacy: true }, token);
    const v = await call('POST', '/vehicles', { registration, make: 'Toyota', model: 'Corolla', categoryId: saloon }, token);
    const date = new Date(Date.now() + 27 * 3600_000).toISOString().slice(0, 10), slot = (await call('GET', `/providers/${kilimani.loc}/slots?date=${date}&vehicleId=${v.id}&serviceIds=${kilimani.service}`, undefined, token)).slots.find((s) => s.available);
    const b = await call('POST', '/bookings', { providerId: kilimani.loc, vehicleId: v.id, serviceIds: [kilimani.service], startsAt: slot.startsAt, expectedTotalKes: 400, requestKey: crypto.randomUUID() }, token);
    if (ago) await db.query(`UPDATE bookings SET starts_at = starts_at - make_interval(days => $2), ends_at = ends_at - make_interval(days => $2), status = $3 WHERE id = $1`, [b.id, ago + 1, ago === 3 ? 'confirmed' : 'collected']);
  }

  // Sample history for the status bars
  await db.query(`INSERT INTO service_stats SELECT s, date_trunc('hour', now()) - make_interval(hours => h), 40, CASE WHEN s = 'sms' AND h IN (5, 200) THEN 2 WHEN s = 'email' AND h = 9 THEN 30 ELSE 0 END, 4000 FROM unnest(ARRAY['api','database','sms','email']) s, generate_series(1, 1500) h`);

  // Sign up, then become an admin
  const boss = number(); await page.goto('/create-account'); await page.getByLabel('Your name').fill('Wanjiku Admin'); await page.getByLabel('Phone number or email').fill(boss); await page.getByRole('checkbox').check(); await click('Create account');
  await page.getByLabel('6-digit code').fill(await t.codeFor(boss)); await heading('Put your car wash on WashOut'); await run('src/db/admin.ts', boss);
  await page.goto('/'); await heading('Needs attention'); await page.getByText('1 booking never started').waitFor(); await snap('01-overview');

  await go('Businesses'); await snap('02-businesses'); await click('Approved 1'); await page.getByRole('link', { name: /Kilimani Shine/ }).click(); await heading('Team notes');
  await page.getByLabel('New note').fill('Called Peter. The permit is up to date.'); await click('Add note'); await page.locator('.events').getByText('Called Peter.').waitFor(); await snap('03-business');

  await go('Bookings'); await page.getByText('KDL 123A').waitFor(); await snap('04-bookings');
  await page.getByLabel('Reference, plate, person or business').fill('njeri'); await page.getByText('1 match', { exact: true }).waitFor(); await page.getByLabel('Reference, plate, person or business').fill(''); await page.getByText('5 bookings').waitFor();
  await page.getByRole('button', { name: /KDL 123A/ }).click(); await heading('History'); await snap('05-booking');
  await click('Cancel booking'); await page.getByLabel('Why?').fill('The car wash has no water today'); await snap('06-cancel'); await click('Cancel booking'); await page.locator('dialog .chip.bad').waitFor();
  await wait(() => /was cancelled by WashOut\. Reason: The car wash has no water today/.test(t.log), 'SMS to the car wash'); await page.getByRole('dialog').getByRole('link', { name: 'Brian Kamau' }).click();

  await heading('Brian Kamau'); await snap('07-customer'); await click('Suspend'); await page.getByLabel('Why?').fill('Repeated false bookings'); await snap('08-suspend'); await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click(); await closed(); await page.getByRole('button', { name: 'Restore account' }).waitFor();
  await go('Customers'); await page.getByText('Brian Kamau').waitFor(); await snap('09-customers');

  await go('Controls'); await snap('10-controls'); await page.getByRole('switch', { name: /Customers can book/ }).click({ force: true }); await heading('Pause new bookings?'); await snap('11-pause'); await click('Pause bookings'); await closed();
  if (await page.getByRole('switch', { name: /Customers can book/ }).isChecked()) problems.push('bookings still look open');
  await page.getByRole('switch', { name: /Customers can book/ }).click({ force: true }); await page.getByText('Customers can book: on').waitFor();
  await page.getByLabel('Upcoming bookings each customer can have').fill('3'); await page.getByLabel('Support phone').fill('0711 000 222'); await click('Save'); await page.getByText('Saved', { exact: true }).waitFor();
  if ((await call('GET', '/support')).phone !== '+254711000222') problems.push('support phone not saved');
  await click('Add vehicle type'); await page.getByLabel('Name', { exact: true }).fill('Golf cart'); await snap('12-vehicle-type'); await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await closed(); await page.getByText('Golf cart').waitFor();

  await go('System status'); await page.getByText('Recent errors').waitFor(); await page.locator('.ticks').nth(2).hover(); await page.locator('.read').nth(2).getByText('messages').waitFor(); await snap('13-status'); await click('24 hours'); await page.getByText('24 hours ago').first().waitFor(); await snap('13b-status-day');

  // A second person joins as support and sees only their pages
  const helper = number(), { page: s } = await t.visitor(small); await s.goto('/create-account'); await s.getByLabel('Your name').fill('Sam Support'); await s.getByLabel('Phone number or email').fill(helper); await s.getByRole('checkbox').check(); await s.getByRole('button', { name: 'Create account' }).click();
  await s.getByLabel('6-digit code').fill(await t.codeFor(helper)); await s.getByRole('heading', { name: 'Put your car wash on WashOut' }).waitFor();
  await go('WashOut team'); await click('Add person'); await page.getByLabel('Their phone number').fill(helper); await snap('14-add-person'); await click('Add'); await closed(); await page.getByText('Sam Support').waitFor(); await snap('15-team');
  await s.goto('/admin'); await s.getByRole('heading', { name: 'Overview' }).waitFor(); await s.getByRole('button', { name: 'More' }).click(); await s.waitForTimeout(400); await t.picture(s, '16-support-more-phone');
  if (await s.getByRole('link', { name: 'Controls' }).count() || await s.getByRole('link', { name: 'Audit log' }).count()) problems.push('support sees admin-only pages');
  await s.goto('/admin/controls'); await s.waitForURL('**/admin');

  await go('Audit log'); await page.getByText('Upcoming bookings per customer: none to 3').waitFor(); await page.getByText('No role to Support').waitFor(); await snap('17-audit');
  await page.getByLabel('Show').selectOption('booking'); await page.getByText('Reason: The car wash has no water today').waitFor();

  // Six busy weeks, paid in the app, so the money pages have something to show
  await db.query(`INSERT INTO bookings SELECT (jsonb_populate_record(k, jsonb_build_object('id', gen_random_uuid(), 'reference', 'WO-T' || lpad((d * 10 + n)::text, 5, '0'), 'request_key', gen_random_uuid(), 'status', CASE WHEN n = 4 THEN 'cancelled' ELSE 'collected' END,
      'starts_at', date_trunc('day', now()) - make_interval(days => d) + make_interval(hours => 5 + n * 2), 'ends_at', date_trunc('day', now()) - make_interval(days => d) + make_interval(hours => 5 + n * 2, mins => 30)))).*
    FROM bookings k, generate_series(1, 45) d, generate_series(0, 4) n WHERE k.registration = 'KDK 482C' AND n <= 1 + (d * 7) % 4`);
  await db.query(`INSERT INTO payments (reference, booking_id, customer_id, amount_kes, method, status, test, created_at, paid_at, commission_cents) SELECT 'sample-' || reference, id, customer_id, total_kes, 'mpesa', 'paid', true, starts_at, starts_at, total_kes * 5 FROM bookings WHERE reference LIKE 'WO-T%' AND status = 'collected'`);
  await db.query(`UPDATE payments SET status = 'refunded', refund_started_at = paid_at, refunded_at = paid_at + interval '2 hours' WHERE id IN (SELECT id FROM payments ORDER BY paid_at DESC LIMIT 2)`);
  const bossId = (await one('SELECT id FROM users WHERE phone = $1', [boss])).id;
  for (const [name, d] of [['Lavington Hand Wash', 25], ['Thika Road Auto Spa', 4]]) { const x = await business(name, name.split(' ')[0], 'approved'); await db.query(`INSERT INTO plan_payments (reference, business_id, paid_by, amount_kes, method, status, test, fee_cents, created_at, paid_at, starts_at, ends_at) VALUES ($1, $2, $3, 2500, 'mpesa', 'paid', true, 3750, now() - make_interval(days => $4), now() - make_interval(days => $4), now() - make_interval(days => $4), now() + make_interval(days => 30 - $4))`, [`plan-${d}`, x.id, bossId, d]); }
  await go('Finance'); await page.getByText('Payments are in test mode').waitFor(); await page.getByRole('cell', { name: 'Kilimani Shine' }).waitFor(); await page.locator('.bars button').last().hover(); await snap('18-finance'); await click('90 days'); await page.waitForURL('**/finance?days=90');
  await go('Overview', 'Needs attention'); await page.getByText("WashOut's income, 30 days").waitFor(); await page.getByRole('heading', { name: 'Car washes to call' }).waitFor(); await page.locator('.feed li').first().waitFor(); await snap('19-overview-busy');
  await page.keyboard.press('Control+k'); await page.getByRole('combobox').fill('kili'); await page.getByRole('option', { name: /Kilimani Shine/ }).waitFor(); await snap('20-search'); await page.keyboard.press('Enter'); await heading('Last 30 days'); await snap('21-business-busy');
});
