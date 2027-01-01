import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { requireUser, userOf } from '../modules/auth.ts';
import type { Deps } from './context.ts';
import { ApiError, notFound } from './errors.ts';

export const PLATFORM_ROLES = ['admin', 'finance', 'support'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
/** What each kind of WashOut staff may do. The portal hides the rest; this list decides. */
const CAN = {
  overview: ['admin', 'finance', 'support'],
  finance: ['admin', 'finance'],
  businesses: ['admin', 'finance', 'support'],
  review: ['admin'],
  customers: ['admin', 'support'],
  suspend: ['admin', 'support'],
  bookings: ['admin', 'finance', 'support'],
  cancel: ['admin', 'support'],
  reviews: ['admin', 'support'],
  controls: ['admin'],
  status: ['admin', 'support'],
  team: ['admin'],
  audit: ['admin', 'finance'],
} as const satisfies Record<string, readonly PlatformRole[]>;
export type AdminAbility = keyof typeof CAN;
const may = (role: string | null, a: AdminAbility) => (CAN[a] as readonly (string | null)[]).includes(role);
export const adminAbilities = (role: string | null) => (Object.keys(CAN) as AdminAbility[]).filter((a) => may(role, a));

/** Everyone else is told the page does not exist. */
export const requireAdmin = (deps: Deps, ability: AdminAbility): RequestHandler[] => [requireUser(deps), (req: Request, _res: Response, next: NextFunction) => {
  const role = userOf(req).platformRole;
  if (!role) throw notFound('Page');
  if (!may(role, ability)) throw new ApiError(403, 'NOT_ALLOWED', "Your role can't do this. Ask a WashOut admin.");
  next();
}];
