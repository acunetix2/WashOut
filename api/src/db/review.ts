// Until the admin portal exists: npm run review -w api -- "Business name" approved
//                               npm run review -w api -- "Business name" info_requested "Please add a clearer photo"
import pg from 'pg';
import { config } from '../config.ts';
import { reviewBusiness } from '../modules/admin.ts';

const [name, decision, note] = process.argv.slice(2);
const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
try {
  if (!name) {
    const { rows } = await pool.query(`SELECT name, phone, status FROM businesses WHERE status = 'submitted' ORDER BY submitted_at`);
    console.log(rows.length ? rows.map((r) => `${r.name}  ${r.phone}`).join('\n') : 'No businesses are waiting for review.');
  } else {
    if (!['approved', 'info_requested', 'rejected', 'suspended'].includes(decision ?? '')) throw new Error('Decision must be approved, info_requested, rejected or suspended');
    const { rows } = await pool.query('SELECT id FROM businesses WHERE name = $1', [name]);
    if (rows.length !== 1) throw new Error(`${rows.length} businesses are called "${name}"`);
    await reviewBusiness({ pool, now: () => new Date(), sms: async (to, text) => { console.log(`[sms to ${to}] ${text}`); } }, null, rows[0].id, decision as 'approved', note ?? null);
    console.log(`${name}: ${decision}`);
  }
} finally { await pool.end(); }
