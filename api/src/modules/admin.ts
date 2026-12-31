import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../lib/adminAccess.ts';
import { audit } from '../lib/audit.ts';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { userOf } from './auth.ts';
import { businessSetup } from './business.ts';

const DECISIONS = { approved: ['submitted', 'suspended'], info_requested: ['submitted'], rejected: ['submitted'], suspended: ['approved'] } as const;

/** Reviews a business and texts it the result. Used by the admin pages and by "npm run review". */
export async function reviewBusiness(deps: Pick<Deps, 'pool' | 'sms' | 'now'>, actor: string | null, businessId: string, decision: keyof typeof DECISIONS, note: string | null) {
  if (decision !== 'approved' && !note) throw new ApiError(400, 'NOTE_REQUIRED', 'Tell the business why.');
  const b = await inTransaction(deps.pool, async (db) => {
    const row = (await db.query('SELECT name, phone, status FROM businesses WHERE id = $1 FOR UPDATE', [businessId])).rows[0];
    if (!row) throw notFound('Business');
    if (!(DECISIONS[decision] as readonly string[]).includes(row.status)) throw new ApiError(409, 'INVALID_STATUS_CHANGE', `This business is ${row.status}.`);
    await db.query('UPDATE businesses SET status = $2, review_note = $3, last_reviewed_at = $4 WHERE id = $1', [businessId, decision, note, deps.now()]);
    await audit(db, { actor, action: `business.${decision}`, type: 'business', id: businessId, reason: note, details: { from: row.status } });
    return row;
  });
  const text = { approved: 'is approved. Customers can now find and book you.', info_requested: `needs more information: ${note}`, rejected: `was not approved: ${note}`, suspended: `is suspended: ${note}` }[decision];
  return deps.sms(b.phone, `WashOut: ${b.name} ${text}`).then(() => true, () => false);
}

/** What an admin checks before deciding: the whole setup, who owns it and what happened so far. */
async function forReview(deps: Deps, id: string) {
  if (!(await deps.pool.query('SELECT 1 FROM businesses WHERE id = $1', [id])).rowCount) throw notFound('Business');
  const person = `coalesce(p.full_name, nullif(u.name, ''))`;
  const [business, owner, history, totals] = await Promise.all([
    businessSetup(deps, id),
    deps.pool.query(`SELECT ${person} AS name, u.phone FROM business_staff m JOIN users u ON u.id = m.user_id LEFT JOIN customer_profiles p ON p.user_id = u.id
      WHERE m.business_id = $1 AND m.role = 'owner' AND m.status = 'active' LIMIT 1`, [id]),
    deps.pool.query(`SELECT substr(a.action, 10) AS action, a.reason, a.created_at AS at, CASE WHEN u.status = 'deleted' THEN 'Deleted account' ELSE ${person} END AS by FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN customer_profiles p ON p.user_id = u.id
      WHERE a.target_type = 'business' AND a.target_id = $1 AND a.action LIKE 'business.%' ORDER BY a.id DESC LIMIT 100`, [id]),
    deps.pool.query(`SELECT count(*)::int AS bookings, count(*) FILTER (WHERE k.status = 'collected')::int AS finished, count(*) FILTER (WHERE k.status = 'cancelled')::int AS cancelled,
      (SELECT count(*)::int FROM business_staff WHERE business_id = $1 AND status = 'active') AS team FROM bookings k JOIN business_locations l ON l.id = k.location_id WHERE l.business_id = $1`, [id]),
  ]);
  return { ...business, owner: owner.rows[0] ?? null, history: history.rows, totals: totals.rows[0] };
}

export function adminRoutes(deps: Deps) {
  const r = Router();
  r.get('/admin/businesses', ...requireAdmin(deps, 'businesses'), async (req, res) => {
    const { status, q } = z.object({ q: z.string().trim().max(80).default(''), status: z.enum(['draft', 'submitted', 'info_requested', 'approved', 'rejected', 'suspended', 'closed']).default('submitted') }).parse(req.query);
    // The longest wait comes first in the review list. Everywhere else the newest does.
    const [items, counts] = await Promise.all([
      deps.pool.query(
        `SELECT id, name, contact_name AS "contactName", phone, status, submitted_at AS "submittedAt", created_at AS "createdAt",
           (SELECT area FROM business_locations WHERE business_id = b.id ORDER BY name LIMIT 1) AS area
         FROM businesses b WHERE status = $1 AND ($2 = '' OR strpos(lower(name), lower($2)) > 0 OR strpos(lower(contact_name), lower($2)) > 0 OR strpos(phone, $3) > 0) ORDER BY coalesce(submitted_at, created_at) ${status === 'submitted' ? 'ASC' : 'DESC'} LIMIT 200`, [status, q, q.replace(/\D/g, '').replace(/^(254|0)/, '') || null]),
      deps.pool.query('SELECT status, count(*)::int AS n FROM businesses GROUP BY status'),
    ]);
    res.json({ items: items.rows, counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.n])) });
  });
  r.get('/admin/businesses/:id', ...requireAdmin(deps, 'businesses'), async (req, res) => { res.json(await forReview(deps, z.uuid().parse(req.params.id))); });
  r.post('/admin/businesses/:id/review', ...requireAdmin(deps, 'review'), async (req, res) => {
    const b = z.object({ decision: z.enum(['approved', 'info_requested', 'rejected', 'suspended']), note: z.string().trim().min(3).max(500).nullish() }).parse(req.body);
    const id = z.uuid().parse(req.params.id), smsSent = await reviewBusiness(deps, userOf(req).id, id, b.decision, b.note ?? null);
    res.json({ ...(await forReview(deps, id)), smsSent });
  });
  return r;
}
