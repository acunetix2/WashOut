import type { Db } from './context.ts';

export interface StampCard { businessId: string; name: string; providerId: string; every: number; maxKes: number; stamps: number; freeWashes: number }

/** A customer's stamps, worked out from their bookings, so cancelling one puts its free wash back by itself. */
export async function stampCards(db: Db, userId: string, businessId: string | null = null): Promise<StampCard[]> {
  const { rows } = await db.query(
    `SELECT b.id AS "businessId", b.name, b.loyalty_every AS every, b.loyalty_max_kes AS "maxKes", x.earned, x.used,
       (SELECT id FROM business_locations WHERE business_id = b.id AND active ORDER BY name LIMIT 1) AS "providerId"
     FROM businesses b CROSS JOIN LATERAL (
       SELECT count(*) FILTER (WHERE k.status = 'collected' AND k.reward_kes = 0)::int AS earned, count(*) FILTER (WHERE k.status <> 'cancelled' AND k.reward_kes > 0)::int AS used
       FROM bookings k JOIN business_locations l ON l.id = k.location_id
       WHERE l.business_id = b.id AND k.customer_id = $1 AND k.created_at >= b.loyalty_since) x
     WHERE b.loyalty_every IS NOT NULL AND b.status = 'approved' AND (b.id = $2 OR ($2::uuid IS NULL AND x.earned > 0)) ORDER BY b.name`, [userId, businessId]);
  return rows.map(({ earned, used, ...b }) => {
    const free = Math.max(0, Math.floor(earned / b.every) - used);
    // A full card shows as complete until its free wash is used.
    return { ...b, freeWashes: free, stamps: Math.max(0, earned - used * b.every - free * b.every) };
  });
}
