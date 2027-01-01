// Walks the car wash portal in a real browser and saves a picture of each screen. The WashOut team's pages are in admin-screens.mjs.
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { file, number, root, small, wait, walk, wide } from './harness.mjs';

await walk({ folder: 'business', port: 4123, sitePort: 5199 }, async (t) => {
  const { problems, run, db, codeFor, call, signIn } = t;
  const { ctx, page } = await t.visitor(), snap = (id, p = page) => t.snap(p, id);
  let locId; t.cleanup.push(async () => { if (locId) await rm(new URL(`api/uploads/public/locations/${locId}/`, root), { recursive: true, force: true }); });
  const click = (n, o = {}) => page.getByRole('button', { name: n, exact: true, ...o }).last().click(), fill = (l, v) => page.getByLabel(l, { exact: true }).last().fill(v), heading = (n) => page.getByRole('heading', { name: n }).last().waitFor();

  // Account
  const phone = number();
  await page.goto('/'); await heading('Welcome back'); await snap('01-sign-in');
  await page.getByRole('link', { name: "Can't sign in?" }).click(); await heading("Can't sign in?"); await snap('02-recover');
  await click('Back'); await page.getByRole('link', { name: 'Create account' }).click();
  await fill('Your name', 'Amina Otieno'); await fill('Phone number or email', phone.replace('+254', '0')); await click('Create account');
  await page.getByText('Please agree to the terms').waitFor(); await snap('03-create-account');
  await page.getByRole('checkbox').check(); await click('Create account'); await heading('Check your phone'); await snap('04-code');
  await fill('6-digit code', await codeFor(phone)); await heading('Put your car wash on WashOut'); await snap('05-start');

  // Registration
  await click('Register your business'); await fill('Business name', 'Riverside Auto Spa'); await fill('Contact person', 'Amina Otieno'); await fill('Business phone', phone); await snap('06-register');
  await click('Continue'); await heading('Location');
  // The place search is pretend, so this does not depend on another service. The map pictures are real.
  const PLACES = [['Riverside Petrol Station', 'Riverside Drive, Kilimani, Nairobi', -1.2701, 36.7921], ['Riverside Drive', 'Kilimani, Nairobi', -1.2712, 36.7968]].map(([title, line, lat, lng]) => ({ title, line, area: 'Riverside', address: `${title}, Nairobi`, lat, lng }));
  await page.route('**/v1/places?*', (r) => { const q = new URL(r.request().url()).searchParams.get('q'); return r.fulfill({ json: q.startsWith('http') ? { exact: true, items: [PLACES[0]] } : { exact: false, items: q.startsWith('river') ? PLACES : [] } }); });
  await page.locator('.maplibregl-canvas').waitFor(); await fill('Find your car wash', 'nowhere at all'); await page.getByText('Nothing found.').waitFor(); await snap('07a-location-nothing');
  await fill('Find your car wash', 'riverside'); await page.getByRole('option').first().waitFor(); await snap('07b-location-search'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.getByText('Pin set.').waitFor(); await page.getByLabel('Address', { exact: true }).and(page.locator('[value="Riverside Drive, Nairobi"]')).waitFor();
  await fill('Find your car wash', 'https://maps.app.goo.gl/abc'); await page.locator('[value="Riverside Petrol Station, Nairobi"]').waitFor();
  await fill('Location name', 'Riverside'); await fill('Address', 'Riverside Drive, next to the petrol station'); await page.waitForTimeout(4000); await snap('07-location');
  // The pin follows a drag and a press, and what the owner typed stays
  const pinAt = () => page.getByRole('link', { name: 'Check it on Google Maps' }).getAttribute('href'), firstPin = await pinAt(); await page.locator('.map').scrollIntoViewIfNeeded(); const marker = await page.locator('.maplibregl-marker').boundingBox(), area = await page.locator('.map').boundingBox();
  await page.mouse.move(marker.x + 13, marker.y + 20); await page.mouse.down(); await page.mouse.move(marker.x + 90, marker.y + 50, { steps: 6 }); await page.mouse.up(); await wait(async () => (await pinAt()) !== firstPin, "the pin to follow a drag"); const secondPin = await pinAt();
  await page.mouse.click(area.x + 120, area.y + 90); await wait(async () => (await pinAt()) !== secondPin, "the pin to follow a press"); await page.locator('[value="Riverside Drive, next to the petrol station"]').waitFor();
  await click('Save and continue'); await heading('Opening hours');
  for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) await page.getByRole('switch', { name: d }).click({ force: true });
  await fill('Monday opens', '06:00'); await fill('Monday closes', '23:45'); await click("Use Monday's times for every day"); await snap('08-hours');
  await click('Save and continue'); await heading('Wash bays'); await fill('New bay', 'Bay 2'); await click('Add bay'); await page.getByText('Bay 2').waitFor(); await snap('09-bays');
  await click('Continue'); await heading('Photo'); await snap('10-photo-empty');
  await page.locator('input[type=file]').setInputFiles(file(new URL('apps/customer/assets/images/wash_foam.jpg', root)));
  await page.locator('.photo img').waitFor(); await page.locator('input[type=file]').setInputFiles(['wash_rinse', 'home_hero'].map((n) => file(new URL(`apps/customer/assets/images/${n}.jpg`, root)))); await page.locator('.shots li').nth(2).waitFor(); await page.getByText('2 photos added').waitFor();
  await click('Use photo 3 as the cover'); await page.getByText('Cover changed').waitFor(); await click('Remove photo 3'); await heading('Remove this photo?'); await click('Remove photo'); await page.locator('dialog').waitFor({ state: 'detached' }); if (await page.locator('.shots li').count() !== 2) problems.push('photo not removed'); await page.waitForTimeout(4200); await snap('10b-photo');
  await click('Continue'); await heading('No services yet');
  const service = async (kind, prices, inc, picture) => {
    await click('Add service'); await page.getByLabel('Type', { exact: true }).selectOption(kind); await fill("What's included", inc);
    for (const [k, v] of Object.entries(prices)) await page.locator('.prices label', { hasText: k }).locator('input').fill(v);
    if (picture) await snap(picture);
    await click('Save service'); await page.locator('dialog').waitFor({ state: 'detached' });
  };
  await service('exterior', { Saloon: '400', SUV: '600', Pickup: '700' }, 'Foam wash, rinse, dry and tyre shine', '11-add-service');
  await service('interior', { Saloon: '600', SUV: '800' }, 'Vacuum, wipe, dashboard and windows'); await snap('12-services');
  await click('Continue'); await heading('Review and send'); await snap('13-review'); await click('Send for review'); await heading('Sent for review'); await snap('14-sent'); await click('Done');

  // An owner cannot open the admin pages. A WashOut admin reviews the business there.
  await page.goto('/admin'); await heading('Riverside Auto Spa is being reviewed');
  const boss = number(), { ctx: office, page: a } = await t.visitor();
  const press = (n) => a.getByRole('button', { name: n, exact: true }).last().click();
  await a.goto('/create-account'); await a.getByLabel('Your name').fill('Wanjiku Admin'); await a.getByLabel('Phone number or email').fill(boss); await a.getByRole('checkbox').check(); await press('Create account');
  await a.getByLabel('6-digit code').fill(await codeFor(boss)); await a.getByRole('heading', { name: 'Put your car wash on WashOut' }).waitFor();
  await run('src/db/admin.ts', boss); await a.goto('/'); await a.getByRole('link', { name: '1 business waiting for review' }).click(); await a.getByText('Riverside Auto Spa').waitFor(); await snap('34-admin-list', a);
  await a.getByRole('link', { name: /Riverside Auto Spa/ }).click(); await a.getByRole('heading', { name: 'History' }).waitFor(); await a.locator('.shot img').waitFor(); await snap('35-admin-review', a);
  await t.picture(a, '35b-admin-review-end');
  await press('Ask for more information'); await a.getByLabel('What do they need to change?').fill('Please add your registration number.'); await snap('36-admin-ask', a); await press('Send request'); await a.getByText('Request sent').waitFor();
  await page.reload(); await page.getByText('Please add your registration number.').waitFor(); await snap('15-more-info');
  await click('Review and send', { exact: false }); await click('Send for review'); await click('Done');
  await a.reload(); await press('Approve'); await a.getByRole('heading', { name: 'Approve this business?' }).waitFor(); await snap('37-admin-approve', a); await a.locator('dialog').getByRole('button', { name: 'Approve' }).click(); await a.getByRole('button', { name: 'Suspend' }).waitFor(); await snap('38-admin-approved', a);
  await wait(() => t.log.includes('Riverside Auto Spa is approved'), 'approval SMS'); await office.close(); await page.reload(); await heading('Today'); await snap('16-today-empty');

  // Real app bookings, made by customers through the API
  const cats = (await call('GET', '/vehicle-categories')).items; ({ id: locId } = (await db.query('SELECT id FROM business_locations')).rows[0]);
  const sid = (await db.query(`SELECT id FROM services WHERE kind = 'exterior'`)).rows[0].id;
  const people = [['Brian Kamau', 'KDL 123A', 'Toyota', 'Corolla', 0, 400], ['Njeri Wambui', 'KDK 482C', 'Mazda', 'CX-5', 1, 600], ['Hassan Ali', 'KCZ 907T', 'Subaru', 'Forester', 1, 600], ['Grace Achieng', 'KDA 551Q', 'Nissan', 'Note', 0, 400]];
  const booked = [], date = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  for (const [fullName, registration, make, model, c, total] of people) {
    const t = await signIn(number()); await call('PUT', '/me', { fullName, acceptPrivacy: true }, t);
    const v = await call('POST', '/vehicles', { registration, make, model, categoryId: cats[c].id }, t);
    const slots = (await call('GET', `/providers/${locId}/slots?date=${date}&vehicleId=${v.id}&serviceIds=${sid}`, undefined, t)).slots.filter((s) => s.available);
    if (!slots.length) throw new Error('no free time left today; run this earlier in the day');
    booked.push(await call('POST', '/bookings', { providerId: locId, vehicleId: v.id, serviceIds: [sid], startsAt: slots[Math.min(1, slots.length - 1)].startsAt, expectedTotalKes: total, requestKey: randomUUID() }, t));
  }
  await page.reload(); await page.locator('.job', { hasText: 'KDL 123A' }).waitFor();
  const card = (p) => page.locator('.job', { hasText: p });
  await card('KDL 123A').getByRole('button', { name: 'Receive vehicle' }).click(); await card('KDL 123A').getByRole('button', { name: 'Start wash' }).click();
  await card('KDK 482C').getByRole('button', { name: 'Receive vehicle' }).click();
  for (const s of ['Start wash', 'Finish wash', 'Mark ready']) await card('KDK 482C').getByRole('button', { name: s }).click();
  await card('KDK 482C').getByText('Ready', { exact: true }).waitFor();

  // Walk-in
  await click('Add walk-in'); await fill('Number plate', 'kbx 318j'); await fill('Make and model', 'Toyota Probox'); await page.locator('.pick .switch').first().click(); await page.locator('.plan').waitFor();
  await fill('Customer name (optional)', 'Joseph'); await snap('17-walk-in'); await click('Add walk-in'); await page.locator('dialog').waitFor({ state: 'detached' }); await page.getByText('KBX 318J').first().waitFor();
  await page.waitForTimeout(4200); await snap('18-today');
  await page.getByRole('button', { name: 'Open KDL 123A' }).click(); await page.getByText('Brian Kamau').waitFor(); await snap('19-booking'); await click('Close'); await page.locator('dialog').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Open KDA 551Q' }).click(); await click('Move to another time'); await page.locator('.slots').waitFor(); await page.locator('.slots button:enabled').last().click(); await snap('20-move'); await click('Move to ', { exact: false }); await page.getByText('Booking moved').waitFor();
  await page.getByText('Time changed').waitFor(); await click('Cancel booking'); await page.getByLabel('Reason').selectOption('Customer asked to cancel'); await snap('21-cancel'); await click('Cancel booking'); await page.locator('dialog .chip.bad').waitFor(); await click('Close'); await page.locator('dialog').waitFor({ state: 'detached' });

  // Everything else
  const go = async (n, h = n) => { await page.locator('aside').getByRole('link', { name: n, exact: true }).click(); await heading(h); };
  await go('Bookings'); await page.locator('.list li').first().waitFor(); await snap('22-bookings');
  await go('Services'); await snap('23-services'); await go('Locations'); await snap('24-locations'); await click('Booking rules'); await snap('25-rules');
  await fill('Customers can book ahead', '21'); await click('Save rules'); await page.getByText('Booking rules saved').waitFor(); await page.waitForTimeout(4200);
  const staff = number();
  await go('Team'); await click('Invite person'); await fill('Phone number', staff); await page.getByText('Wash bay', { exact: true }).click(); await snap('26-invite'); await click('Send invite'); await heading('Waiting to join'); await page.waitForTimeout(4200); await snap('27-team');
  await go('Reports'); await page.getByText('Finished washes by day').waitFor(); await page.locator('.bars button').last().hover(); await snap('28-reports');
  await go('Business details'); await snap('29-business'); await go('Your account'); await snap('30-account');
  // Email, then a password for it. Codes come from the log; the wait between codes is cleared for this throwaway database.
  const fresh = async (to) => { await db.query(`DELETE FROM rate_limits WHERE key LIKE 'otp-gap:%'`); mark = t.log.length; return () => wait(() => t.log.slice(mark).split('\n').findLast((l) => /code is \d{6}/.test(l))?.match(/code is (\d{6})/)[1], `new code for ${to}`); };
  let mark = 0, code = await fresh('email');
  await click('Add and verify'); await fill('Email', 'amina@example.com'); await snap('39-add-email'); await click('Send code'); await heading('Check your email'); await snap('40-email-code');
  await fill('6-digit code', await code()); await page.getByText('Email verified').waitFor(); await page.locator('dialog').waitFor({ state: 'detached' });
  await click('Set password'); await fill('New password', 'clean car 42'); await snap('41-password'); await click('Save password'); await page.getByText('Password set', { exact: true }).waitFor(); await page.locator('dialog').waitFor({ state: 'detached' });
  await click('Sign out other devices'); await page.getByText(/Signed out of|signed in anywhere else/).waitFor(); await page.waitForTimeout(4200); await snap('42-account-ready');
  // The owner still has bookings open, so deleting is refused and nothing changes.
  await click('Delete account'); await page.getByText('Riverside Auto Spa will close').waitFor(); await snap('43-delete'); await click('Send code to ', { exact: false }); await page.getByText(/Your business has \d+ open booking/).waitFor(); await click('Keep my account'); await page.locator('dialog').waitFor({ state: 'detached' });
  await page.setViewportSize(small); await page.getByRole('button', { name: 'More' }).click(); await page.waitForTimeout(400); await t.picture(page, '31-more-phone'); await click('Close');
  await page.setViewportSize(wide);
  // Offline, then back
  await go('Today'); await ctx.setOffline(true); await page.getByText("You're offline.").waitFor(); await snap('32-offline'); await ctx.setOffline(false);

  // A wash-bay worker accepts the invite and must not see customer contacts or owner pages
  const { page: w } = await t.visitor(small);
  await w.goto('/create-account'); await w.getByLabel('Your name').fill('Kevin Mwangi'); await w.getByLabel('Phone number or email').fill(staff); await w.getByRole('checkbox').check(); await w.getByRole('button', { name: 'Create account' }).click();
  await w.getByLabel('6-digit code').fill(await codeFor(staff)); await w.getByRole('button', { name: 'Join' }).click(); await w.getByRole('heading', { name: 'Today' }).waitFor(); await w.getByRole('button', { name: /^Here/ }).click(); await w.waitForTimeout(500);
  await t.picture(w, '33-wash-bay-phone');
  if (await w.getByRole('button', { name: 'Add walk-in' }).count() || await w.getByRole('link', { name: 'Reports' }).count()) problems.push('wash bay sees desk or owner controls');
  await w.goto('/reports'); await w.waitForURL('**/today');
  await w.getByRole('button', { name: /^Here/ }).click(); await w.getByRole('button', { name: 'Open KDL 123A' }).click(); await w.getByRole('heading', { name: 'History' }).waitFor(); if (/Brian|07\d\d \d{3}/.test(await w.locator('dialog').innerText())) problems.push('wash bay sees customer contacts');

  // The worker deletes their own account. The business carries on.
  code = await fresh('worker'); await w.goto('/account'); await w.getByRole('button', { name: 'Delete account' }).click(); await w.getByRole('button', { name: /^Send code to/ }).click(); await w.getByRole('heading', { name: 'Enter the code to delete' }).waitFor();
  await w.getByLabel('6-digit code').fill(await code()); await w.waitForTimeout(400); await t.picture(w, '44-delete-code-phone');
  await w.getByRole('button', { name: 'Delete my account' }).click(); await w.getByRole('heading', { name: 'Welcome back' }).waitFor();
  if ((await db.query('SELECT 1 FROM users WHERE phone = $1', [staff])).rowCount) problems.push('deleted worker still has an account');
  await go('Team'); await page.getByText('Amina Otieno').first().waitFor(); if (await page.getByText('Kevin Mwangi').count()) problems.push('deleted worker still on the team'); await go('Today');

  // Two tabs share one sign-in, and signing out ends both
  const second = await ctx.newPage(); await Promise.all([second.goto('/today'), page.reload()]); await second.getByRole('heading', { name: 'Today' }).waitFor(); await heading('Today');
  await go('Your account'); await click('Sign out'); await heading('Welcome back'); await second.getByRole('heading', { name: 'Welcome back' }).waitFor();
});
