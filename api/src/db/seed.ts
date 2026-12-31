// Sample data for local development only. Names, numbers, prices and rules here are examples, not decisions.
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const day = (opens: string, closes: string, days = [0, 1, 2, 3, 4, 5, 6]) => days.map((d) => [d, opens, closes] as const);
const providers = [
  { name: 'AutoSpa Kilimani', owner: '+254700000001', area: 'Kilimani', address: 'Argwings Kodhek Road, Kilimani', lat: -1.2921, lng: 36.7856,
    photo: 'sample_autospa.jpg', mode: 'instant', cutoff: 120, bays: 2, hours: day('07:00', '21:00'), base: 350,
    about: 'Hand wash and interior cleaning in Kilimani, with a waiting area on site.' },
  { name: 'CarCare Pro', owner: '+254700000002', area: 'Kileleshwa', address: 'Othaya Road, Kileleshwa', lat: -1.2806, lng: 36.7817,
    photo: 'sample_carcare.jpg', mode: 'manual', cutoff: 60, bays: 1, hours: day('08:00', '20:00', [1, 2, 3, 4, 5, 6]), base: 300,
    about: 'Small team, one car at a time.' },
  { name: 'Karen Shine Garage', owner: '+254700000003', area: 'Karen', address: 'Ngong Road, Karen', lat: -1.3197, lng: 36.7073,
    photo: null, mode: 'instant', cutoff: null, bays: 3, hours: day('08:00', '20:00'), base: 500,
    about: 'Detailing and upholstery cleaning for all vehicle sizes.' },
];
const services = [
  ['exterior', 'Exterior wash', 'Foam wash, rinse, dry, tyre shine', 30, 1],
  ['interior', 'Interior clean', 'Vacuum, wipe, dashboard, windows', 45, 1.4],
  ['full', 'Full detail', 'Exterior and interior, polish, tyre shine', 90, 2.8],
] as const;

export async function seed(databaseUrl: string) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query('BEGIN');
    if ((await db.query('SELECT 1 FROM businesses LIMIT 1')).rowCount) { console.log('data already present, nothing changed'); await db.query('ROLLBACK'); return; }
    const categories: [string, number][] = [];
    // The migrations add the vehicle types. The sample car washes accept these three.
    for (const [name, factor] of [['Saloon', 1], ['SUV', 1.4], ['Pickup', 1.6]] as const) {
      categories.push([(await db.query('SELECT id FROM vehicle_categories WHERE name = $1', [name])).rows[0].id, factor]);
    }
    for (const p of providers) {
      const user = (await db.query('INSERT INTO users (phone, phone_verified) VALUES ($1, true) RETURNING id', [p.owner])).rows[0].id;
      const biz = (await db.query(
        `INSERT INTO businesses (name, contact_name, phone, description, status, last_reviewed_at) VALUES ($1,'Sample owner',$2,$3,'approved',now()) RETURNING id`,
        [p.name, p.owner, p.about])).rows[0].id;
      await db.query(`INSERT INTO business_staff (business_id, user_id, role) VALUES ($1,$2,'owner')`, [biz, user]);
      const loc = (await db.query(
        `INSERT INTO business_locations (business_id, name, area, address, lat, lng, confirmation_mode, cancel_cutoff_minutes, reschedule_cutoff_minutes, photo_path)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9) RETURNING id`, [biz, p.name, p.area, p.address, p.lat, p.lng, p.mode, p.cutoff, p.photo])).rows[0].id;
      if (p.photo) await db.query('INSERT INTO location_photos (location_id, path, sort) VALUES ($1,$2,1) ON CONFLICT DO NOTHING', [loc, p.photo]);
      for (const h of p.hours) await db.query('INSERT INTO location_hours VALUES ($1,$2,$3,$4)', [loc, ...h]);
      for (let i = 1; i <= p.bays; i++) await db.query('INSERT INTO wash_bays (location_id, name) VALUES ($1,$2)', [loc, `Bay ${i}`]);
      for (const [i, [kind, name, inclusions, minutes, factor]] of services.entries()) {
        const s = (await db.query('INSERT INTO services (business_id, kind, name, inclusions, duration_minutes, sort) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
          [biz, kind, name, inclusions, minutes, i])).rows[0].id;
        for (const [cat, f] of categories) {
          await db.query('INSERT INTO service_prices VALUES ($1,$2,$3,$4)', [s, loc, cat, Math.round((p.base * factor * f) / 50) * 50]);
        }
      }
    }
    await db.query('COMMIT');
    console.log('sample data added');
  } finally { await db.end(); }
}
if (import.meta.main) {
  const { config, storage } = await import('../config.ts');
  if (config.NODE_ENV === 'production') throw new Error('Sample data must not be added in production');
  for (const p of providers) if (p.photo) await storage.put(p.photo, await readFile(new URL(`../../sample-media/${p.photo}`, import.meta.url)), 'image/jpeg');
  await seed(config.DATABASE_URL);
}
