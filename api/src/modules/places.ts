import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../lib/context.ts';
import { ApiError } from '../lib/errors.ts';
import { findPlaces, placeAt } from '../lib/places.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { requireUser, userOf } from './auth.ts';

/** Finding a place in Kenya, so owners do not have to type an address and coordinates. */
export function placeRoutes(deps: Deps) {
  const r = Router(), user = requireUser(deps), get = deps.fetchPlaces ?? fetch;
  r.get('/places', user, async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(3, 'Type 3 letters or more.').max(2000) }).parse(req.query);
    await rateLimit(deps, `places:${userOf(req).id}`, 60, 60);
    res.json(await findPlaces(get, q).catch(() => { throw new ApiError(502, 'SEARCH_DOWN', "The search isn't working right now. Try again, or move the map to your car wash."); }));
  });
  r.get('/places/at', user, async (req, res) => {
    const at = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }).parse(req.query);
    await rateLimit(deps, `places:${userOf(req).id}`, 60, 60);
    res.json(await placeAt(get, at.lat, at.lng));
  });
  return r;
}
