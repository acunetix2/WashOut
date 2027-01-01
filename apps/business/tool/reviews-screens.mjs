// Walks reviews and the loyalty card in a real browser: a car wash reads and answers them, sets up its card, and WashOut hides a bad one.
import { number, small, walk } from './harness.mjs';

await walk({ folder: 'reviews', port: 4127, sitePort: 5201 }, async (t) => {
  const { db, run, problems, call, signIn } = t, { page } = await t.visitor(), snap = (id, p = page) => t.snap(p, id), one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const join = async (p, name, phone) => { await p.goto('/create-account'); await p.getByLabel('Your name').fill(name); await p.getByLabel('Phone number or email').fill(phone); await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Create account' }).click(); await p.getByLabel('6-digit code').fill(await t.codeFor(phone)); await p.getByRole('heading', { name: 'Put your car wash on WashOut' }).waitFor(); };
  const click = (n, p = page) => p.getByRole('button', { name: n, exact: true }).last().click(), closed = (p = page) => p.locator('dialog').waitFor({ state: 'detached' });
  const owner = number(); await join(page, 'Amina Otieno', owner);
  const uid = (await one('SELECT id FROM users WHERE phone = $1', [owner])).id, saloon = (await one(`SELECT id FROM vehicle_categories WHERE name = 'Saloon'`)).id;
  const biz = (await one(`INSERT INTO businesses (name, contact_name, phone, status) VALUES ('Riverside Auto Spa', 'Amina Otieno', $1, 'approved') RETURNING id`, [owner])).id; await db.query(`INSERT INTO business_staff (business_id, user_id, role) VALUES ($1, $2, 'owner')`, [biz, uid]);
  const loc = (await one(`INSERT INTO business_locations (business_id, name, area, address, lat, lng) VALUES ($1, 'Riverside', 'Riverside', 'Riverside Drive', -1.27, 36.79) RETURNING id`, [biz])).id;
  for (let d = 0; d < 7; d++) await db.query(`INSERT INTO location_hours VALUES ($1, $2, '00:00', '23:45')`, [loc, d]);
  await db.query(`INSERT INTO wash_bays (location_id, name) VALUES ($1, 'Bay 1'), ($1, 'Bay 2'), ($1, 'Bay 3'), ($1, 'Bay 4')`, [loc]);
  const service = (await one(`INSERT INTO services (business_id, kind, name, inclusions, duration_minutes) VALUES ($1, 'exterior', 'Exterior wash', 'Foam and rinse', 30) RETURNING id`, [biz])).id; await db.query('INSERT INTO service_prices VALUES ($1, $2, $3, 350)', [service, loc, saloon]);

  await page.goto('/customers'); await page.getByText('No reviews yet').waitFor(); await snap('01-none');
  await page.getByRole('button', { name: 'Loyalty card' }).click(); await page.getByRole('switch').click({ force: true }); await page.getByLabel('Washes to earn a free one').fill('1'); await page.getByLabel('Most a free wash is worth').fill('300');
  await click('Save'); await page.getByText('Use 2 or more.').waitFor(); await page.getByLabel('Washes to earn a free one').fill('2'); await click('Save'); await page.getByText('Loyalty card saved').waitFor(); await page.waitForTimeout(4200); await snap('02-loyalty');

  // Four finished washes, then one with the free wash
  const people = [], date = new Date(Date.now() + 27 * 3600_000).toISOString().slice(0, 10);
  const wash = async (c, useReward = false) => {
    const slot = (await call('GET', `/providers/${loc}/slots?date=${date}&vehicleId=${c.v}&serviceIds=${service}`, undefined, c.token)).slots.filter((s) => s.available).at(useReward ? 0 : -1);
    const b = (await call('POST', '/bookings', { providerId: loc, vehicleId: c.v, serviceIds: [service], startsAt: slot.startsAt, expectedTotalKes: useReward ? 50 : 350, requestKey: crypto.randomUUID(), useReward }, c.token)).id;
    if (!useReward) for (const s of ['vehicle_received', 'washing', 'completed', 'ready_for_collection', 'collected']) await db.query(`INSERT INTO booking_events (booking_id, type, from_status, to_status, actor_role) SELECT id, 'status', status, $2, 'owner' FROM bookings WHERE id = $1`, [b, s]).then(() => db.query('UPDATE bookings SET status = $2 WHERE id = $1', [b, s]));
    return b;
  };
  for (const [fullName, registration, stars, comment] of [['Brian Kamau', 'KDL 123A', 5, 'Spotless, and they finished early. The seats smell new again.'], ['Njeri Wambui', 'KDK 482C', 4, ''], ['Hassan Ali', 'KCZ 907T', 1, 'These people are thieves, call the owner on 0700 000 000']]) {
    const token = await signIn(number()); await call('PUT', '/me', { fullName, acceptPrivacy: true }, token);
    const c = { token, v: (await call('POST', '/vehicles', { registration, make: 'Toyota', model: 'Corolla', categoryId: saloon }, token)).id }; people.push(c);
    await call('PUT', `/bookings/${await wash(c)}/review`, { stars, ...(comment && { comment }) }, token);
  }
  await wash(people[0]); await wash(people[0], true);
  await page.goto('/customers'); await page.getByText('Spotless, and they').waitFor(); await snap('03-reviews');
  await page.getByRole('button', { name: 'Reply to Brian K.' }).click(); await page.getByLabel('Your reply').fill('Thank you Brian. See you next time.'); await snap('04-reply'); await click('Save reply'); await closed(); await page.getByText('See you next time').waitFor();
  await page.goto('/bookings'); await page.locator('input[type=date]').first().fill(date).catch(() => {}); await page.getByRole('button', { name: /KDL 123A/ }).first().click(); await page.getByText('Free wash from loyalty card').waitFor(); await snap('05-free-wash');

  await page.goto('/locations'); await page.getByRole('button', { name: 'What you have' }).click(); await page.getByText('Mini mart').click(); await page.getByText('Waiting area').click(); await snap('05b-on-site'); await click('Save'); await page.getByText('Saved', { exact: true }).waitFor();
  if (!(await call('GET', '/providers?amenities=shop,waiting')).items.length) problems.push('search does not find the mini mart');

  // WashOut hides the abusive one
  const boss = number(), { page: a } = await t.visitor(); await join(a, 'Wanjiku Admin', boss); await run('src/db/admin.ts', boss); await a.goto('/admin/reviews'); await a.getByText('These people are thieves').waitFor(); await snap('06-admin', a);
  await a.getByRole('button', { name: 'Hide the review by Hassan A.' }).click(); await a.getByLabel('Reason').fill('Insult and a phone number'); await snap('07-hide', a); await click('Hide review', a); await closed(a); await a.getByText('These people are thieves').waitFor({ state: 'detached' });
  await a.getByRole('button', { name: 'Hidden' }).click(); await a.getByText('These people are thieves').waitFor(); await a.goto('/admin/audit'); await a.getByText('Hid a review').waitFor(); await a.getByText('Free after 2 washes, up to KES 300').waitFor(); await snap('08-audit', a);

  // A manager can reply, but only the owner changes the card
  const helper = number(), { page: m } = await t.visitor(small); await join(m, 'Peter Manager', helper); await db.query(`INSERT INTO business_staff (business_id, user_id, role) SELECT $1, id, 'manager' FROM users WHERE phone = $2`, [biz, helper]);
  await m.goto('/customers?tab=loyalty'); await m.getByText('Only the owner can change this.').waitFor(); await t.picture(m, '09-manager-phone'); if (await m.getByRole('switch').count()) problems.push('a manager can change the loyalty card');
});
