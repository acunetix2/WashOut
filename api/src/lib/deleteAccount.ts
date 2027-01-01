import { audit } from './audit.ts';
import type { Db } from './context.ts';
import { ApiError } from './errors.ts';

const OWNED = `SELECT business_id FROM business_staff WHERE user_id = $1 AND role = 'owner' AND status = 'active'`;

/** Nobody may be left waiting: open bookings, as a customer or at a business this person owns, come first. */
export async function refuseIfBusy(db: Db, userId: string, now: Date) {
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE k.customer_id = $1)::int AS mine, count(*) FILTER (WHERE l.business_id IN (${OWNED}))::int AS business
     FROM bookings k JOIN business_locations l ON l.id = k.location_id
     WHERE (k.customer_id = $1 OR l.business_id IN (${OWNED}))
       AND (k.status IN ('vehicle_received','waiting','washing','quality_inspection','completed','ready_for_collection') OR (k.status IN ('pending_confirmation','confirmed') AND k.ends_at > $2))`, [userId, now]);
  const { mine, business } = rows[0];
  const n = (x: number) => `${x} open booking${x > 1 ? 's' : ''}`;
  if (business) throw new ApiError(409, 'BOOKINGS_OPEN', `Your business has ${n(business)}. Finish or cancel ${business > 1 ? 'them' : 'it'} first.`);
  if (mine) throw new ApiError(409, 'BOOKINGS_OPEN', `You have ${n(mine)} in the WashOut app. Cancel or finish ${mine > 1 ? 'them' : 'it'} first.`);
}

/** Erases who the person was. Car washes keep their booking records, without the customer's name or number. Run inside a transaction. Returns the pictures to remove from storage afterwards. */
export async function deleteAccount(db: Db, userId: string, now: Date): Promise<string[]> {
  const { phone, email } = (await db.query('SELECT phone, email FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
  // Bookings take the same location lock and need an active location, so none can slip in while the business closes.
  await db.query(`UPDATE business_locations SET active = false WHERE business_id IN (${OWNED})`, [userId]);
  await refuseIfBusy(db, userId, now);

  // The listed number stays only where customers have past washes to ask about.
  const closed = (await db.query(
    `UPDATE businesses b SET status = 'closed', contact_name = '', email = NULL,
       phone = CASE WHEN EXISTS (SELECT 1 FROM bookings k JOIN business_locations l ON l.id = k.location_id WHERE l.business_id = b.id) THEN phone ELSE '' END
     WHERE id IN (${OWNED}) RETURNING id`, [userId])).rows.map((r) => r.id as string);
  for (const id of closed) await audit(db, { actor: userId, action: 'business.closed', type: 'business', id });
  await db.query('DELETE FROM payout_accounts WHERE business_id = ANY($1)', [closed]);
  await db.query('UPDATE plan_payments SET phone = NULL WHERE paid_by = $1 OR business_id = ANY($2)', [userId, closed]);
  await db.query('DELETE FROM business_invites WHERE business_id = ANY($1) OR phone = $2', [closed, phone]);
  await db.query(`UPDATE business_staff SET status = 'removed' WHERE user_id = $1 OR business_id = ANY($2)`, [userId, closed]);

  await db.query(`DELETE FROM admin_notes WHERE target_type = 'user' AND target_id = $1`, [userId]);
  await db.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM favourites WHERE user_id = $1', [userId]);
  // The stars stay in the car wash's score. What the person wrote goes.
  await db.query('UPDATE reviews SET comment = NULL WHERE customer_id = $1', [userId]);
  await db.query('DELETE FROM vehicles v WHERE customer_id = $1 AND NOT EXISTS (SELECT 1 FROM bookings WHERE vehicle_id = v.id)', [userId]);
  await db.query(`UPDATE vehicles SET registration = '', make = '', model = '', notes = NULL, is_primary = false, archived_at = coalesce(archived_at, $2) WHERE customer_id = $1`, [userId, now]);
  await db.query('UPDATE payments SET phone = NULL WHERE customer_id = $1', [userId]);
  const pictures = (await db.query('DELETE FROM customer_profiles WHERE user_id = $1 RETURNING photo_path', [userId])).rows.flatMap((r) => r.photo_path ?? []) as string[];
  await db.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
  await db.query('DELETE FROM auth_verifications WHERE strpos(identifier, $1) > 0', [email]);
  await db.query('DELETE FROM auth_accounts WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM auth_sessions WHERE user_id = $1', [userId]);
  await db.query(
    `UPDATE users SET status = 'deleted', phone = NULL, phone_verified = false, name = '', image = NULL, platform_role = NULL,
       email = gen_random_uuid()::text || '@phone.washout.invalid', email_verified = false, updated_at = $2 WHERE id = $1`, [userId, now]);
  await audit(db, { actor: userId, action: 'user.deleted', type: 'user', id: userId });
  return pictures;
}
