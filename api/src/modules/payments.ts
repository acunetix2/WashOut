import { randomBytes } from 'node:crypto';
import { type Request, Router } from 'express';
import { z } from 'zod';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { count, recordError } from '../lib/health.ts';
import { type PaymentGateway, Refused } from '../lib/paystack.ts';
import { phoneSchema } from '../lib/phone.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { settings } from '../lib/settings.ts';
import { requirePhone, requireUser, userOf } from './auth.ts';
import { bookingsWhere } from './bookings.ts';

const SECOND = 1000, MINUTE = 60 * SECOND;
/** M-Pesa gives the customer 180 seconds. A card page may stay open longer. */
const GIVE_UP = { mpesa: 4 * MINUTE, card: 30 * MINUTE } as const;
const FINAL = ['confirmed', 'vehicle_received', 'waiting', 'washing', 'quality_inspection', 'completed', 'ready_for_collection'];
interface Row { id: string; reference: string; booking_id: string; amount_kes: number; method: 'mpesa' | 'card' | 'cash'; status: string; created_at: Date; checked_at: Date | null; refund_sent_at: Date | null; customer_id: string }

const lockBooking = async (db: Db, id: string) => (await db.query('SELECT id, customer_id, status, total_kes FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
const said = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error');

/** Runs one call to Paystack and notes on the status page whether it worked. */
async function asked<T>(deps: Deps, work: (g: PaymentGateway) => Promise<T>): Promise<T> {
  const at = performance.now(), done = (ok: boolean) => count(deps.pool, 'payments', ok, performance.now() - at, deps.background);
  try { const v = await work(deps.payments!); done(true); return v; } catch (e) {
    // A refusal, such as a wrong number, is an answer. The service is working.
    done(e instanceof Refused);
    if (!(e instanceof Refused)) await recordError(deps.pool, 'payments', said(e)).catch(() => {});
    throw e;
  }
}
async function fail(db: Db, id: string, why: string) {
  await db.query(`UPDATE payments SET status = 'failed', failure = $2 WHERE id = $1 AND status = 'waiting'`, [id, why]);
}

/** Paystack has the money. A payment for a cancelled or already paid booking is sent straight back. */
async function settle(deps: Deps, p: Row, feeCents: number | null) {
  await inTransaction(deps.pool, async (db) => {
    const b = await lockBooking(db, p.booking_id);
    const now = deps.now(), paid = await db.query(`SELECT 1 FROM payments WHERE booking_id = $1 AND status = 'paid'`, [p.booking_id]);
    const giveBack = b.status === 'cancelled' || !!paid.rowCount;
    // "failed" is included because a customer can approve just after we stopped waiting.
    const done = await db.query(
      `UPDATE payments SET status = $2, paid_at = $3, fee_cents = $4, failure = NULL, refund_started_at = $5 WHERE id = $1 AND status IN ('waiting','failed')`,
      [p.id, giveBack ? 'refunding' : 'paid', now, feeCents, giveBack ? now : null]);
    if (done.rowCount) await db.query(`DELETE FROM payments WHERE booking_id = $1 AND status = 'at_wash'`, [p.booking_id]);
  });
}

/** Asks Paystack how a payment stands. Nothing the app or a message claims is trusted without this. */
async function check(deps: Deps, p: Row) {
  if (p.status !== 'waiting' && p.status !== 'failed') return;
  const c = await asked(deps, (g) => g.find(p.reference));
  await deps.pool.query('UPDATE payments SET checked_at = $2 WHERE id = $1', [p.id, deps.now()]);
  if (c.status === 'success') {
    if (c.amountCents !== p.amount_kes * 100 || c.currency !== 'KES') {
      await recordError(deps.pool, 'payments', `Payment ${p.reference} came back with a different amount`);
      return;
    }
    return settle(deps, p, c.feeCents ?? null);
  }
  if (p.status !== 'waiting') return;
  const old = deps.now().getTime() - p.created_at.getTime() > GIVE_UP[p.method as 'mpesa' | 'card'];
  if (c.status === 'failed') await fail(deps.pool, p.id, 'declined');
  else if (old) await fail(deps.pool, p.id, 'no_answer');
}

/** Sends waiting refunds and looks up the ones on their way. Safe to run at any time, from several copies of the API. */
export async function sweepRefunds(deps: Deps) {
  if (!deps.payments) return;
  const now = deps.now();
  const { rows } = await deps.pool.query(
    `UPDATE payments SET refund_claimed_at = $1 WHERE id IN (
       SELECT id FROM payments WHERE status = 'refunding' AND refund_problem IS NULL AND test = $3 AND (refund_claimed_at IS NULL OR refund_claimed_at < $2)
       ORDER BY refund_started_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`, [now, new Date(now.getTime() - 2 * MINUTE), deps.payments.test]);
  for (const p of rows as Row[]) {
    const reference = `refund-${p.id}`;
    try {
      if (!p.refund_sent_at) {
        await asked(deps, (g) => g.refund({ payment: p.reference, reference, amountCents: p.amount_kes * 100 }));
        await deps.pool.query('UPDATE payments SET refund_sent_at = $2 WHERE id = $1', [p.id, now]);
      }
      const s = await asked(deps, (g) => g.findRefund(reference));
      if (s === 'processed') await deps.pool.query(`UPDATE payments SET status = 'refunded', refunded_at = $2 WHERE id = $1 AND status = 'refunding'`, [p.id, now]);
      else if (s === 'failed' || s === 'needs-attention') await stuck(deps, p, s === 'failed' ? 'Paystack could not send the refund' : 'Paystack needs the customer\'s account details');
    } catch (e) {
      // A refusal will not fix itself. Anything else is tried again later.
      if (e instanceof Refused) await stuck(deps, p, said(e));
    }
  }
}
async function stuck(deps: Deps, p: Row, why: string) {
  await deps.pool.query('UPDATE payments SET refund_problem = $2 WHERE id = $1', [p.id, why.slice(0, 300)]);
  await recordError(deps.pool, 'payments', `Refund for ${p.reference} needs a person: ${why}`);
}
const later = (deps: Deps, work: Promise<unknown>) => { const w = work.catch((e) => { if (!deps.quiet) console.error('payments', said(e)); }); deps.background?.(w); };

export function paymentRoutes(deps: Deps) {
  const r = Router(), auth = requireUser(deps), gateway = deps.payments;
  // Any change may have cancelled a paid booking, so refunds are sent right after it.
  if (gateway) r.use((req, res, next) => { if (req.method !== 'GET') res.on('finish', () => later(deps, sweepRefunds(deps))); next(); });

  const open = async () => !!gateway && (await settings(deps)).paymentsOpen;
  const mine = async (where: string, args: unknown[]) => {
    const rows = (await deps.pool.query(`SELECT * FROM payments WHERE ${where} ORDER BY created_at DESC LIMIT 200`, args)).rows;
    const bookings = new Map((await bookingsWhere(deps, 'k.id = ANY($1)', [[...new Set(rows.map((p) => p.booking_id))]])).map((b) => [b.id, b]));
    return rows.map((p) => ({ id: p.id, reference: p.reference, booking: bookings.get(p.booking_id), amountKes: p.amount_kes, method: p.method, status: p.status, test: p.test, phone: p.phone,
      checkoutUrl: p.status === 'waiting' ? p.checkout_url : null, createdAt: p.created_at, paidAt: p.paid_at, refundStartedAt: p.refund_started_at, refundedAt: p.refunded_at }));
  };
  const row = async (id: string) => (await deps.pool.query('SELECT * FROM payments WHERE id = $1', [id])).rows[0] as Row;
  /** At most one question to Paystack every few seconds per payment, however often the app asks. */
  const refresh = async (p: Row) => {
    if (!gateway || p.status !== 'waiting' || (p.checked_at && deps.now().getTime() - p.checked_at.getTime() < 4 * SECOND)) return;
    await check(deps, p).catch(() => {});
  };

  r.get('/wallet', auth, async (req, res) => {
    const id = userOf(req).id;
    for (const p of (await deps.pool.query(`SELECT * FROM payments WHERE customer_id = $1 AND status = 'waiting'`, [id])).rows) await refresh(p);
    later(deps, sweepRefunds(deps));
    const items = await mine('customer_id = $1', [id]);
    res.json({ open: await open(), test: gateway?.test ?? false, items });
  });
  r.get('/payments/done', (_req, res) => {
    res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>WashOut</title><body style="font:18px system-ui;color:#00143b;text-align:center;padding:64px 24px"><h1 style="font-size:26px">All done here</h1><p>Go back to the WashOut app to see the result.</p>');
  });
  r.get('/payments/:id', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id), p = await row(id);
    if (!p || p.customer_id !== userOf(req).id) throw notFound('Payment');
    await refresh(p);
    res.json((await mine('id = $1', [id]))[0]);
  });

  r.post('/bookings/:id/pay', auth, requirePhone, async (req, res) => {
    const user = userOf(req), bookingId = z.uuid().parse(req.params.id);
    const input = z.object({ method: z.enum(['mpesa', 'card', 'cash']), phone: phoneSchema.optional(), expectedKes: z.number().int() }).parse(req.body);
    if (input.method === 'mpesa' && !input.phone) throw new ApiError(400, 'INVALID_INPUT', 'Enter your M-Pesa number.');
    if (!await open()) throw new ApiError(409, 'PAYMENTS_CLOSED', 'Paying in the app is not open. Please pay at the car wash.');
    await rateLimit(deps, `pay:${user.id}`, 10, 600);
    const waiting = (await deps.pool.query(`SELECT * FROM payments WHERE booking_id = $1 AND customer_id = $2 AND status = 'waiting'`, [bookingId, user.id])).rows[0] as Row | undefined;
    if (waiting) await check(deps, waiting).catch(() => {});

    const made = await inTransaction(deps.pool, async (db) => {
      const b = await lockBooking(db, bookingId);
      if (!b || b.customer_id !== user.id) throw notFound('Booking');
      const old = (await db.query(`SELECT id, status, method FROM payments WHERE booking_id = $1 AND status IN ('waiting','paid','at_wash')`, [bookingId])).rows;
      const paid = old.find((p) => p.status === 'paid'), open = old.find((p) => p.status === 'waiting');
      if (paid) return { id: paid.id as string, isNew: false };
      // A PIN request is still on the phone. An unfinished card page can be left for another way to pay.
      if (open && open.method === 'mpesa') return { id: open.id as string, isNew: false };
      if (!FINAL.includes(b.status)) throw new ApiError(409, 'CANNOT_PAY', b.status === 'pending_confirmation' ? 'You can pay once the car wash confirms.' : "This booking can't be paid in the app.");
      if (b.total_kes !== input.expectedKes) throw new ApiError(409, 'PRICE_CHANGED', `The price is now KES ${b.total_kes.toLocaleString('en-KE')}. Please check it before you pay.`);
      if (b.total_kes < 1) throw new ApiError(409, 'CANNOT_PAY', 'There is nothing to pay for this booking.');
      if (open) await fail(db, open.id, 'replaced');
      await db.query(`DELETE FROM payments WHERE booking_id = $1 AND status = 'at_wash'`, [bookingId]);
      const reference = `WP-${randomBytes(6).toString('hex').toUpperCase()}`;
      const { id } = (await db.query(
        `INSERT INTO payments (reference, booking_id, customer_id, amount_kes, method, phone, status, test, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [reference, bookingId, user.id, b.total_kes, input.method, input.method === 'mpesa' ? input.phone : null, input.method === 'cash' ? 'at_wash' : 'waiting', gateway!.test, deps.now()])).rows[0];
      return { id: id as string, isNew: true, reference, amountCents: b.total_kes * 100 };
    });

    if (made.isNew && input.method !== 'cash') {
      // Paystack requires an email. This one is not the customer's, so theirs is not shared.
      const host = new URL(deps.publicUrl ?? 'https://example.com').hostname, email = `customer-${user.id}@${host.includes('.') ? host : 'example.com'}`;
      const o = { reference: made.reference!, amountCents: made.amountCents!, email };
      try {
        if (input.method === 'mpesa') await asked(deps, (g) => g.promptMpesa({ ...o, phone: input.phone! }));
        else {
          const url = await asked(deps, (g) => g.cardPage({ ...o, returnTo: `${deps.publicUrl ?? ''}/v1/payments/done` }));
          await deps.pool.query('UPDATE payments SET checkout_url = $2 WHERE id = $1', [made.id, url]);
        }
      } catch (e) {
        // After a lost connection the PIN request may still have gone out, so keep waiting and ask again. Without its page a card payment cannot happen.
        if (e instanceof Refused || input.method === 'card') await fail(deps.pool, made.id, 'not_started');
      }
    }
    res.status(made.isNew ? 201 : 200).json((await mine('id = $1', [made.id]))[0]);
  });

  r.post('/payments/webhook', async (req: Request & { rawBody?: Buffer }, res) => {
    if (!gateway || !req.rawBody || !gateway.genuine(req.rawBody, req.headers)) return void res.status(401).end();
    const { event, data } = req.body as { event?: string; data?: { reference?: string } };
    if (event?.startsWith('charge.') && data?.reference) {
      const p = (await deps.pool.query('SELECT * FROM payments WHERE reference = $1', [data.reference])).rows[0];
      // An error here answers 500, so Paystack sends the message again.
      if (p) await check(deps, p);
    }
    if (event?.startsWith('refund.')) await deps.pool.query(`UPDATE payments SET refund_claimed_at = NULL WHERE reference = $1 AND status = 'refunding' AND refund_sent_at IS NOT NULL`, [(data as { transaction_reference?: string })?.transaction_reference ?? '']);
    res.status(200).end();
  });
  return r;
}
