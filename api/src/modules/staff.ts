import type { Request } from 'express';
import type { Db } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { userOf } from './auth.ts';

export type Role = 'owner' | 'manager' | 'front_desk' | 'supervisor' | 'wash_bay';
/** What each role may do (PRD 6.4, least privilege). The portal hides what a role cannot do; this list decides. */
const CAN = {
  setup: ['owner', 'manager'],
  submit: ['owner'],
  money: ['owner'],
  team: ['owner', 'manager'],
  reports: ['owner', 'manager'],
  desk: ['owner', 'manager', 'front_desk', 'supervisor'],
  assign: ['owner', 'manager', 'front_desk', 'supervisor'],
  work: ['owner', 'manager', 'front_desk', 'supervisor', 'wash_bay'],
} as const satisfies Record<string, readonly Role[]>;
export type Ability = keyof typeof CAN;
export const abilities = (role: Role) => (Object.keys(CAN) as Ability[]).filter((a) => (CAN[a] as readonly Role[]).includes(role));

export interface Member { staffId: string; businessId: string; role: Role; status: string }
type Target = { business: string } | { location: string } | { booking: string } | { service: string } | { bay: string };
const FIND: Record<string, string> = {
  business: '$2::uuid',
  location: '(SELECT business_id FROM business_locations WHERE id = $2)',
  service: '(SELECT business_id FROM services WHERE id = $2)',
  bay: '(SELECT l.business_id FROM wash_bays w JOIN business_locations l ON l.id = w.location_id WHERE w.id = $2)',
  booking: '(SELECT l.business_id FROM bookings k JOIN business_locations l ON l.id = k.location_id WHERE k.id = $2)',
};
/** People outside the business get "not found", so other businesses' records are never confirmed to exist. */
export async function member(db: Db, req: Request, target: Target, ability: Ability): Promise<Member> {
  const [kind, id] = Object.entries(target)[0]!;
  const m = (await db.query(
    `SELECT m.id AS "staffId", m.business_id AS "businessId", m.role, b.status FROM business_staff m JOIN businesses b ON b.id = m.business_id
     WHERE m.user_id = $1 AND m.status = 'active' AND m.business_id = ${FIND[kind]}`, [userOf(req).id, id])).rows[0] as Member | undefined;
  if (!m) throw notFound(kind[0]!.toUpperCase() + kind.slice(1));
  if (!(CAN[ability] as readonly Role[]).includes(m.role)) throw new ApiError(403, 'NOT_ALLOWED', "Your role can't make this change.");
  if (m.status === 'suspended' && ability !== 'work' && req.method !== 'GET') throw new ApiError(403, 'BUSINESS_SUSPENDED', 'This business is suspended. Please contact WashOut.');
  return m;
}
