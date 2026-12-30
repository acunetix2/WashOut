// Chooses who can open the admin pages: npm run admin -w api -- 0712345678 [--remove] [--live]
import pg from 'pg';
import { config } from '../config.ts';
import { audit } from '../lib/audit.ts';
import { inTransaction } from '../lib/context.ts';
import { phoneSchema } from '../lib/phone.ts';

// Add --live for the live site. Without it, this uses the database on this computer.
const args = process.argv.slice(2), live = args.includes('--live'), remove = args.includes('--remove'), number = args.find((a) => !a.startsWith('--'));
const unknown = args.find((a) => a.startsWith('--') && !['--live', '--remove'].includes(a));
if (unknown) throw new Error(`Unknown option ${unknown}`);
if (live && !process.env.NEON_DATABASE_URL) throw new Error('--live needs NEON_DATABASE_URL in api/.env');
const pool = new pg.Pool({ connectionString: live ? process.env.NEON_DATABASE_URL : config.DATABASE_URL });
console.log(live ? 'LIVE database' : 'Database on this computer (add --live for the live site)');
try {
  if (!number) {
    const { rows } = await pool.query(`SELECT name, phone FROM users WHERE platform_role = 'admin' ORDER BY name`);
    console.log(rows.length ? rows.map((r) => `${r.name || 'No name'}  ${r.phone}`).join('\n') : 'There are no admins yet.');
  } else {
    const phone = phoneSchema.parse(number);
    await inTransaction(pool, async (db) => {
      const user = (await db.query('UPDATE users SET platform_role = $2 WHERE phone = $1 RETURNING id, name', [phone, remove ? null : 'admin'])).rows[0];
      if (!user) throw new Error(`Nobody has an account with ${phone}. They need to sign up first.`);
      await audit(db, { actor: null, action: remove ? 'user.admin_removed' : 'user.admin_added', type: 'user', id: user.id });
      console.log(`${user.name || phone} ${remove ? 'is no longer an admin' : 'is now an admin'}`);
    });
  }
} finally { await pool.end(); }
