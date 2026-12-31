import { randomBytes } from 'node:crypto';
import type { Deps } from './context.ts';
import { count, recordError } from './health.ts';
import { type PaymentGateway, Refused, type Split } from './paystack.ts';

const MINUTE = 60_000;
/** M-Pesa gives people 180 seconds. A card page may stay open longer. */
const GIVE_UP = { mpesa: 4 * MINUTE, card: 30 * MINUTE } as const;
export type Method = keyof typeof GIVE_UP;
export const said = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error');
export const newChargeReference = (prefix: 'WP' | 'WM') => `${prefix}-${randomBytes(6).toString('hex').toUpperCase()}`;

/** Runs one call to Paystack and notes on the status page whether it worked. */
export async function asked<T>(deps: Deps, work: (g: PaymentGateway) => Promise<T>): Promise<T> {
  const at = performance.now(), done = (ok: boolean) => count(deps.pool, 'payments', ok, performance.now() - at, deps.background);
  try { const v = await work(deps.payments!); done(true); return v; } catch (e) {
    // A refusal, such as a wrong number, is an answer. The service is working.
    done(e instanceof Refused);
    if (!(e instanceof Refused)) await recordError(deps.pool, 'payments', said(e)).catch(() => {});
    throw e;
  }
}

/** Sends the M-Pesa PIN request, or makes the card page. "failed" means no money can come from it. */
export async function begin(deps: Deps, o: { reference: string; amountKes: number; method: Method; phone?: string; payer: string; split?: Split }): Promise<{ failed: boolean; url?: string }> {
  // Paystack requires an email. This one is not the person's, so theirs is not shared.
  const host = new URL(deps.publicUrl ?? 'https://example.com').hostname, email = `${o.payer}@${host.includes('.') ? host : 'example.com'}`;
  const charge = { reference: o.reference, amountCents: o.amountKes * 100, email, split: o.split };
  try {
    if (o.method === 'mpesa') { await asked(deps, (g) => g.promptMpesa({ ...charge, phone: o.phone! })); return { failed: false }; }
    return { failed: false, url: await asked(deps, (g) => g.cardPage({ ...charge, returnTo: `${deps.publicUrl ?? ''}/v1/payments/done` })) };
  } catch (e) {
    // After a lost connection the PIN request may still have gone out, so keep waiting and ask again. Without its page a card payment cannot happen.
    return { failed: e instanceof Refused || o.method === 'card' };
  }
}

export type Verdict = { is: 'paid'; feeCents: number | null } | { is: 'failed'; why: string } | { is: 'open' };
/** Asks Paystack how a payment stands. Nothing an app or a message claims is trusted without this. */
export async function verdict(deps: Deps, p: { reference: string; amount_kes: number; method: string; created_at: Date }): Promise<Verdict> {
  const c = await asked(deps, (g) => g.find(p.reference));
  if (c.status === 'success') {
    if (c.amountCents === p.amount_kes * 100 && c.currency === 'KES') return { is: 'paid', feeCents: c.feeCents ?? null };
    await recordError(deps.pool, 'payments', `Payment ${p.reference} came back with a different amount`);
    return { is: 'open' };
  }
  if (c.status === 'failed') return { is: 'failed', why: 'declined' };
  return deps.now().getTime() - p.created_at.getTime() > GIVE_UP[p.method as Method] ? { is: 'failed', why: 'no_answer' } : { is: 'open' };
}
/** At most one question to Paystack every few seconds per payment, however often an app asks. */
export const askedJustNow = (deps: Deps, checkedAt: Date | null) => !!checkedAt && deps.now().getTime() - checkedAt.getTime() < 4000;
