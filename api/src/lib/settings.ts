import { z } from 'zod';
import type { Deps } from './context.ts';

/** What admins can change without a new release. Missing values use these defaults. */
export const settingsSchema = z.object({
  bookingsOpen: z.boolean().default(true),
  registrationsOpen: z.boolean().default(true),
  /** Paying in the customer app. Needs a Paystack key as well. */
  paymentsOpen: z.boolean().default(false),
  maintenance: z.boolean().default(false),
  maintenanceMessage: z.string().trim().max(160).default(''),
  /** Bookings one customer may have open at once. Null means no limit. */
  maxOpenBookings: z.number().int().min(1, 'Use 1 or more.').max(100).nullable().default(null),
  /** Null uses SUPPORT_PHONE. */
  supportPhone: z.string().trim().regex(/^\+?\d{9,15}$/, 'Enter a phone number, like +254712345678.').nullable().default(null),
});
export type Settings = z.infer<typeof settingsSchema>;

const KEEP_MS = 15_000, kept = new WeakMap<object, { at: number; value: Settings }>();
/** Kept for a few seconds, because every request checks it. Another copy of the API sees a change within that time. */
export async function settings(deps: Pick<Deps, 'pool'>): Promise<Settings> {
  const k = kept.get(deps.pool);
  if (k && Date.now() - k.at < KEEP_MS) return k.value;
  const { rows } = await deps.pool.query(`SELECT value FROM settings WHERE key = 'platform'`);
  const value = settingsSchema.parse(rows[0]?.value ?? {});
  kept.set(deps.pool, { at: Date.now(), value });
  return value;
}
export const forgetSettings = (deps: Pick<Deps, 'pool'>) => { kept.delete(deps.pool); };
export const supportPhone = async (deps: Pick<Deps, 'pool' | 'supportPhone'>) => (await settings(deps)).supportPhone || deps.supportPhone || null;
