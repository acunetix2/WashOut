import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { audit } from '../lib/audit.ts';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { requireUser, userOf } from './auth.ts';

const DECISIONS = { approved: ['submitted', 'suspended'], info_requested: ['submitted'], rejected: ['submitted'], suspended: ['approved'] } as const;

/** Reviews a business. Used by the admin portal, once built, and by "npm run review" until then. */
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
  await deps.sms(b.phone, `WashOut: ${b.name} ${text}`).catch(() => {});
}

export function adminRoutes(deps: Deps) {
  const r = Router();
  const admin: RequestHandler = (req, _res, next) => { if (userOf(req).platformRole !== 'admin') throw notFound('Page'); next(); };
  r.get('/admin/businesses', requireUser(deps), admin, async (req, res) => {
    const { status } = z.object({ status: z.enum(['draft', 'submitted', 'info_requested', 'approved', 'rejected', 'suspended']).default('submitted') }).parse(req.query);
    res.json({ items: (await deps.pool.query(
      `SELECT id, name, contact_name AS "contactName", phone, email, registration_number AS "registrationNumber", status, submitted_at AS "submittedAt" FROM businesses WHERE status = $1 ORDER BY submitted_at NULLS LAST LIMIT 200`, [status])).rows });
  });
  r.post('/admin/businesses/:id/review', requireUser(deps), admin, async (req, res) => {
    const b = z.object({ decision: z.enum(['approved', 'info_requested', 'rejected', 'suspended']), note: z.string().trim().min(3).max(500).nullish() }).parse(req.body);
    await reviewBusiness(deps, userOf(req).id, z.uuid().parse(req.params.id), b.decision, b.note ?? null);
    res.status(204).end();
  });
  return r;
}
