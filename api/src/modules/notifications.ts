import { Router } from 'express';
import { z } from 'zod';
import type { Db, Deps } from '../lib/context.ts';
import { requireUser, userOf } from './auth.ts';

export interface PendingSms { id: string; phone: string; text: string }

/** Saves an in-app notification inside the caller's transaction. Send the SMS after commit with deliver(). */
export async function notify(db: Db, userId: string, bookingId: string, title: string, body: string): Promise<PendingSms> {
  const { rows } = await db.query(
    `WITH n AS (INSERT INTO notifications (user_id, booking_id, title, body) VALUES ($1,$2,$3,$4) RETURNING id)
     SELECT n.id, u.phone FROM n, users u WHERE u.id = $1`, [userId, bookingId, title, body]);
  return { id: rows[0].id, phone: rows[0].phone, text: `WashOut: ${body}` };
}
export async function deliver(deps: Deps, message: PendingSms | null) {
  if (!message) return;
  let status = 'sent';
  try { await deps.sms(message.phone, message.text); } catch { status = 'failed'; }
  await deps.pool.query('UPDATE notifications SET sms_status = $2 WHERE id = $1', [message.id, status])
    .catch((e) => console.error('notification status not saved', e));
}

/** For the filters in the app. Anything new counts as a booking update until it is listed here. */
const KIND = `CASE WHEN title IN ('Payment received', 'Refund sent') THEN 'payment'
  WHEN title IN ('Vehicle received', 'Wash started', 'Ready for collection', 'Thank you') THEN 'wash' ELSE 'booking' END`;
/** Without a list, everything is meant. Older versions of the app send none. */
const chosen = z.object({ ids: z.array(z.uuid()).max(200).optional() });

export function notificationRoutes(deps: Deps) {
  const r = Router();
  const auth = requireUser(deps);
  r.get('/notifications', auth, async (req, res) => {
    const { rows } = await deps.pool.query(
      `SELECT id, booking_id AS "bookingId", ${KIND} AS kind, title, body, read_at AS "readAt", created_at AS "createdAt"
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [userOf(req).id]);
    res.json({ items: rows, unread: rows.filter((n) => !n.readAt).length });
  });
  r.post('/notifications/read', auth, async (req, res) => {
    const { ids } = chosen.parse(req.body);
    await deps.pool.query('UPDATE notifications SET read_at = $2 WHERE user_id = $1 AND read_at IS NULL AND ($3::uuid[] IS NULL OR id = ANY($3))', [userOf(req).id, deps.now(), ids ?? null]);
    res.status(204).end();
  });
  // The app always names what it clears, so an update that arrives meanwhile is not lost.
  r.post('/notifications/clear', auth, async (req, res) => {
    const { ids } = chosen.required().parse(req.body);
    await deps.pool.query('DELETE FROM notifications WHERE user_id = $1 AND id = ANY($2)', [userOf(req).id, ids]);
    res.status(204).end();
  });
  return r;
}
