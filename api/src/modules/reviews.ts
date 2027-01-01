import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../lib/adminAccess.ts';
import { audit } from '../lib/audit.ts';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { stampCards } from '../lib/loyalty.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { requireUser, userOf } from './auth.ts';
import { member } from './staff.ts';

const DAY = 86_400_000, PAGE = 20, REVIEW_DAYS = 30;
const text = z.string().trim().max(500, 'Use up to 500 characters.');
const paged = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) });
/** First name and one initial, such as "Asha W.", because anyone can read reviews. */
const SHORT = `coalesce(split_part(p.full_name, ' ', 1) || coalesce(' ' || nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', ''), 'Customer')`;
const FIELDS = `r.booking_id AS id, r.stars, r.comment, r.reply, r.replied_at AS "repliedAt", r.created_at AS "createdAt", ${SHORT} AS name`;
const FROM = `FROM reviews r JOIN business_locations l ON l.id = r.location_id JOIN businesses b ON b.id = l.business_id JOIN bookings k ON k.id = r.booking_id LEFT JOIN customer_profiles p ON p.user_id = r.customer_id`;

export function reviewRoutes(deps: Deps) {
  const r = Router(), auth = requireUser(deps);
  const idOf = (v: unknown) => z.uuid().parse(v);
  async function list(fields: string, where: string, args: unknown[], page: number) {
    const [items, sum] = await Promise.all([
      deps.pool.query(`SELECT ${fields} ${FROM} WHERE ${where} ORDER BY r.created_at DESC, r.booking_id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, args),
      deps.pool.query(`SELECT r.stars, count(*)::int AS n ${FROM} WHERE ${where} GROUP BY r.stars`, args),
    ]);
    const counts = [1, 2, 3, 4, 5].map((s) => (sum.rows.find((x) => x.stars === s)?.n ?? 0) as number), total = counts.reduce((a, b) => a + b, 0);
    return { items: items.rows, total, page, pageSize: PAGE, counts, average: total ? Math.round(counts.reduce((a, n, i) => a + n * (i + 1), 0) / total * 10) / 10 : null };
  }

  r.get('/providers/:id/reviews', async (req, res) => {
    res.json(await list(FIELDS, `r.location_id = $1 AND r.hidden_at IS NULL AND b.status = 'approved' AND l.active`, [idOf(req.params.id)], paged.parse(req.query).page));
  });

  /** Adds or changes the customer's review. Once the car wash has answered it stays as it is, so the answer still makes sense. */
  r.put('/bookings/:id/review', auth, async (req, res) => {
    const id = idOf(req.params.id), userId = userOf(req).id, now = deps.now();
    const v = z.object({ stars: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5), comment: text.optional() }).parse(req.body);
    await rateLimit(deps, `review:${userId}`, 20, 3600);
    const k = (await deps.pool.query(
      `SELECT k.status, k.location_id, (SELECT max(created_at) FROM booking_events WHERE booking_id = k.id AND to_status = 'collected') AS done FROM bookings k WHERE k.id = $1 AND k.customer_id = $2`, [id, userId])).rows[0];
    if (!k) throw notFound('Booking');
    if (k.status !== 'collected') throw new ApiError(409, 'NOT_FINISHED', 'You can review the wash after you collect your vehicle.');
    if (now.getTime() - (k.done?.getTime() ?? 0) > REVIEW_DAYS * DAY) throw new ApiError(409, 'TOO_LATE', `Reviews close ${REVIEW_DAYS} days after the wash.`);
    const saved = await deps.pool.query(
      `INSERT INTO reviews (booking_id, location_id, customer_id, stars, comment, created_at) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (booking_id) DO UPDATE SET stars = $4, comment = $5 WHERE reviews.reply IS NULL AND reviews.hidden_at IS NULL
       RETURNING stars, comment, reply`, [id, k.location_id, userId, v.stars, v.comment || null, now]);
    if (!saved.rowCount) throw new ApiError(409, 'REVIEW_LOCKED', "This review can't be changed any more.");
    res.json(saved.rows[0]);
  });

  r.get('/business/:id/reviews', auth, async (req, res) => {
    const q = paged.extend({ locationId: z.uuid().optional() }).parse(req.query), m = await member(deps.pool, req, { business: idOf(req.params.id) }, 'reports');
    res.json(await list(`${FIELDS}, k.reference, l.name AS "locationName"`, 'l.business_id = $1 AND r.hidden_at IS NULL AND ($2::uuid IS NULL OR l.id = $2)', [m.businessId, q.locationId ?? null], q.page));
  });
  r.put('/business/reviews/:id/reply', auth, async (req, res) => {
    const id = idOf(req.params.id), { reply } = z.object({ reply: text.min(2, 'Write a reply.') }).parse(req.body);
    await member(deps.pool, req, { booking: id }, 'setup');
    const saved = await deps.pool.query('UPDATE reviews SET reply = $2, replied_at = $3 WHERE booking_id = $1 AND hidden_at IS NULL RETURNING reply, replied_at AS "repliedAt"', [id, reply, deps.now()]);
    if (!saved.rowCount) throw notFound('Review');
    res.json(saved.rows[0]);
  });

  r.get('/admin/reviews', ...requireAdmin(deps, 'reviews'), async (req, res) => {
    const q = paged.extend({ show: z.enum(['all', 'low', 'hidden']).default('all') }).parse(req.query);
    res.json(await list(`${FIELDS}, k.reference, b.id AS "businessId", b.name AS "businessName", r.hidden_at AS "hiddenAt"`,
      { all: 'r.hidden_at IS NULL', low: 'r.hidden_at IS NULL AND r.stars <= 2', hidden: 'r.hidden_at IS NOT NULL' }[q.show], [], q.page));
  });
  /** For insults, private details and fakes. A low score alone is no reason, so the reason is kept in the audit log. */
  r.post('/admin/reviews/:id/visibility', ...requireAdmin(deps, 'reviews'), async (req, res) => {
    const id = idOf(req.params.id), v = z.object({ hidden: z.boolean(), reason: z.string().trim().min(3, 'Give a reason.').max(300) }).parse(req.body);
    await inTransaction(deps.pool, async (db) => {
      const done = await db.query('UPDATE reviews SET hidden_at = $2 WHERE booking_id = $1 AND (hidden_at IS NULL) = $3', [id, v.hidden ? deps.now() : null, v.hidden]);
      if (!done.rowCount) throw new ApiError(409, 'ALREADY_DONE', 'Someone already changed this review. Load the page again.');
      await audit(db, { actor: userOf(req).id, action: v.hidden ? 'review.hidden' : 'review.restored', type: 'review', id, reason: v.reason });
    });
    res.status(204).end();
  });

  r.put('/favourites/:id', auth, async (req, res) => {
    const id = idOf(req.params.id);
    const ok = await deps.pool.query(
      `WITH l AS (SELECT l.id FROM business_locations l JOIN businesses b ON b.id = l.business_id WHERE l.id = $2 AND l.active AND b.status = 'approved'),
         n AS (INSERT INTO favourites (user_id, location_id) SELECT $1, id FROM l ON CONFLICT DO NOTHING) SELECT 1 FROM l`, [userOf(req).id, id]);
    if (!ok.rowCount) throw notFound('Car wash');
    res.status(204).end();
  });
  r.delete('/favourites/:id', auth, async (req, res) => {
    await deps.pool.query('DELETE FROM favourites WHERE user_id = $1 AND location_id = $2', [userOf(req).id, idOf(req.params.id)]);
    res.status(204).end();
  });

  r.get('/loyalty', auth, async (req, res) => { res.json({ items: await stampCards(deps.pool, userOf(req).id) }); });
  r.get('/providers/:id/loyalty', auth, async (req, res) => {
    const b = (await deps.pool.query('SELECT business_id FROM business_locations WHERE id = $1', [idOf(req.params.id)])).rows[0];
    if (!b) throw notFound('Car wash');
    res.json({ card: (await stampCards(deps.pool, userOf(req).id, b.business_id))[0] ?? null });
  });
  return r;
}
