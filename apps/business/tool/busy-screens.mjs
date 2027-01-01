// A car wash in the middle of a busy day, to judge the portal with real amounts of work on it: bays, search, bookings and three months of reports.
import { number, walk } from './harness.mjs';

await walk({ folder: 'busy', port: 4129, sitePort: 5203 }, async (t) => {
  const { db, problems } = t, { page } = await t.visitor(), snap = (id) => t.snap(page, id), one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const owner = number(); await page.goto('/create-account'); await page.getByLabel('Your name').fill('Amina Otieno'); await page.getByLabel('Phone number or email').fill(owner); await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Create account' }).click(); await page.getByLabel('6-digit code').fill(await t.codeFor(owner)); await page.getByRole('heading', { name: 'Put your car wash on WashOut' }).waitFor();
  const cat = (await one(`SELECT id FROM vehicle_categories WHERE name = 'Saloon'`)).id, biz = (await one(`INSERT INTO businesses (name, contact_name, phone, status) VALUES ('Riverside Auto Spa', 'Amina Otieno', $1, 'approved') RETURNING id`, [owner])).id;
  await db.query(`INSERT INTO business_staff (business_id, user_id, role) SELECT $1, id, 'owner' FROM users WHERE phone = $2`, [biz, owner]);
  const loc = (await one(`INSERT INTO business_locations (business_id, name, area, address, lat, lng) VALUES ($1, 'Riverside', 'Riverside', 'Riverside Drive', -1.27, 36.79) RETURNING id`, [biz])).id;
  // Open hours follow the clock, so the picture is a busy day whenever this runs.
  const now = new Date(), nairobi = new Date(now.getTime() + 3 * 3600_000), h = Math.min(18, Math.max(6, nairobi.getUTCHours())), two = (n) => String(n).padStart(2, '0'), open = h - 4, close = Math.min(23, h + 6);
  for (let d = 0; d < 7; d++) await db.query('INSERT INTO location_hours VALUES ($1, $2, $3, $4)', [loc, d, `${two(open)}:00`, `${two(close)}:00`]);
  const bays = []; for (const n of ['Bay 1', 'Bay 2', 'Bay 3', 'Detailing']) bays.push((await one('INSERT INTO wash_bays (location_id, name) VALUES ($1, $2) RETURNING id', [loc, n])).id);
  const jobs = []; for (const [kind, name, min, price] of [['exterior', 'Exterior wash', 30, 400], ['full', 'Full wash', 60, 900], ['interior', 'Interior cleaning', 45, 700], ['detailing', 'Detailing', 150, 4500], ['carpet', 'Carpet cleaning', 90, 2500]]) jobs.push({ id: (await one('INSERT INTO services (business_id, kind, name, inclusions, duration_minutes) VALUES ($1, $2, $3, $3, $4) RETURNING id', [biz, kind, name, min])).id, kind, name, min, price });
  const cars = ['Toyota Corolla', 'Mazda CX-5', 'Subaru Forester', 'Nissan Note', 'Toyota Hilux', 'Honda Fit', 'Mercedes C200', 'Isuzu D-Max'], people = ['Brian Kamau', 'Njeri Wambui', 'Hassan Ali', 'Grace Achieng', 'Kevin Mwangi', 'Faith Chebet', 'Otieno Ouma'];
  let n = 0, seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = async (bay, start, job, status) => { n++; const plate = `KD${'ABCDEFGH'[n % 8]} ${100 + ((n * 37) % 899)}${'QWRTZ'[n % 5]}`;
    await db.query(`WITH k AS (INSERT INTO bookings (reference, source, location_id, bay_id, walk_in_name, walk_in_phone, registration, vehicle_label, category_id, status, starts_at, ends_at, total_kes) VALUES ($1,'walk_in',$2,$3,$4,'+254700000000',$5,$6,$7,$8,$9,$10,$11) RETURNING id), e AS (INSERT INTO booking_events (booking_id, type, to_status, actor_role, created_at) SELECT id, 'status', $8, 'owner', $9::timestamptz FROM k)
      INSERT INTO booking_services (booking_id, service_id, name, kind, price_kes, duration_minutes) SELECT id, $12, $13, $14, $11, $15 FROM k`, [`WO-${200000 + n}`, loc, bay, people[n % people.length], plate, cars[n % cars.length], cat, status, start, new Date(start.getTime() + job.min * 60_000), job.price, job.id, job.name, job.kind, job.min]); return plate; };
  const midnight = Date.parse(`${nairobi.toISOString().slice(0, 10)}T00:00:00+03:00`), at = (hour, back = 0) => new Date(midnight - back * 86_400_000 + hour * 3_600_000), clock = (now.getTime() - midnight) / 3_600_000;
  let plate;
  for (const [i, bay] of bays.entries()) for (let x = open + i * .25; x < close - 1;) {
    const job = i === 3 ? jobs[3 + Math.floor(rand() * 2)] : jobs[Math.floor(rand() * 3)], end = x + job.min / 60; if (end > close) break;
    const status = end < clock - .8 ? 'collected' : end < clock ? 'ready_for_collection' : x <= clock ? (i === 2 ? 'vehicle_received' : 'washing') : rand() > .85 ? 'pending_confirmation' : 'confirmed';
    plate = await add(bay, at(x), job, status); x = end + Math.ceil(rand() * 3) / 4;
  }
  for (let back = 1; back < 180; back++) { const day = new Date(midnight - back * 86_400_000 + 12 * 3_600_000).getUTCDay(), many = Math.round((day === 6 ? 9 : day === 0 ? 7 : 3) * (back < 90 ? 1.2 : 1) * (.6 + rand() * .8)); for (let i = 0; i < many; i++) { const peak = day === 6 || day === 0 ? 10 : 16; await add(bays[i % 4], at(Math.round(Math.min(19, Math.max(7, peak + (rand() + rand() - 1) * 6))), back), jobs[Math.floor(rand() * 5)], rand() > .93 ? 'cancelled' : 'collected'); } }

  await page.goto('/today'); await page.locator('.slot').first().waitFor(); await snap('01-today');
  await page.keyboard.press('Control+k'); await page.getByRole('combobox').fill(plate.replace(' ', '').toLowerCase()); await page.getByRole('option', { name: new RegExp(plate) }).waitFor(); await page.waitForTimeout(200); await t.picture(page, '02-search');
  await page.keyboard.press('Enter'); await page.getByRole('heading', { name: 'History' }).waitFor(); await snap('03-booking'); await page.getByRole('button', { name: 'Close' }).click(); await page.locator('dialog').waitFor({ state: 'detached' });
  await page.goto('/bookings'); await page.locator('.list li').first().waitFor(); await snap('04-bookings');
  await page.goto('/reports'); await page.getByText('Busy hours').waitFor(); await page.getByRole('button', { name: '90 days' }).click(); await page.getByText(/than the 90 days before/).first().waitFor(); await page.waitForTimeout(500); await snap('05-reports');
  await page.evaluate(() => document.querySelector('.heat').scrollIntoView({ block: 'center' })); await page.locator('.heat i').nth(20).hover(); await t.picture(page, '06-busy-hours');
  await page.goto('/services'); await page.waitForTimeout(600); await snap('07-services');
  if (await page.evaluate(() => !!document.querySelector('dialog[open]'))) problems.push('a dialog was left open');
});
