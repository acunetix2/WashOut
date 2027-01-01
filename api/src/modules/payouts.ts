import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../lib/audit.ts';
import type { Auth } from '../lib/betterAuth.ts';
import { asked, askedJustNow, begin, newChargeReference, verdict } from '../lib/charges.ts';
import type { Db, Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { type Bank, type PaymentGateway, Refused, type Split } from '../lib/paystack.ts';
import { phoneSchema } from '../lib/phone.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { type Settings, settings } from '../lib/settings.ts';
import { requirePhone, requireUser, sendFreshCode, useFreshCode, userOf } from './auth.ts';
import { member } from './staff.ts';

const PAGE = 50, DAY = 86_400_000;
type PlanName = 'growth' | 'pro';
interface PlanRow { id: string; reference: string; business_id: string; plan: PlanName; amount_kes: number; method: 'mpesa' | 'card'; status: string; created_at: Date; checked_at: Date | null }

interface PaidMonth { plan: PlanName; percent: number; amount_kes: number; starts_at: Date; ends_at: Date }
/** Paid months that have not ended, in order. They follow each other without gaps, and the first one is running now. */
const paidMonths = async (db: Db, businessId: string, test: boolean, now: Date): Promise<PaidMonth[]> =>
  (await db.query(`SELECT plan, commission_percent AS percent, amount_kes, starts_at, ends_at FROM plan_payments WHERE business_id = $1 AND test = $2 AND status = 'paid' AND ends_at > $3 ORDER BY starts_at, ends_at`, [businessId, test, now])).rows;
/** Moving up from Growth to Pro starts at once. Every other change waits for the months already paid. */
const movesUp = (months: PaidMonth[], to: PlanName) => to === 'pro' && months[0]?.plan === 'growth';
/** What the unused whole days of Growth are worth. */
const unusedKes = (months: PaidMonth[], now: Date) => months.filter((m) => m.plan === 'growth').reduce((n, m) => {
  const days = (from: Date) => Math.floor((m.ends_at.getTime() - from.getTime()) / DAY);
  return n + Math.floor(m.amount_kes * days(m.starts_at > now ? m.starts_at : now) / days(m.starts_at));
}, 0);
/** How one wash's money is shared. Null when the business has not said where to be paid. */
export async function shareOut(deps: Deps, db: Db, businessId: string, totalKes: number): Promise<{ commissionCents: number; split: Split | null }> {
  const { test } = deps.payments!, [month] = await paidMonths(db, businessId, test, deps.now()), percent = month ? month.percent : (await settings(deps)).commissionPercent;
  const commissionCents = Math.round(totalKes * percent);
  const code = (await db.query('SELECT subaccount_code FROM payout_accounts WHERE business_id = $1 AND test = $2', [businessId, test])).rows[0]?.subaccount_code as string | undefined;
  return { commissionCents, split: code ? { subaccount: code, commissionCents } : null };
}

/** Asks Paystack about a plan payment. Every payment that arrives adds a month, even a late one. */
export async function checkPlan(deps: Deps, p: PlanRow) {
  if (p.status !== 'waiting' && p.status !== 'failed') return;
  const v = await verdict(deps, p), now = deps.now();
  await deps.pool.query('UPDATE plan_payments SET checked_at = $2 WHERE id = $1', [p.id, now]);
  if (v.is === 'failed') await failPlan(deps.pool, p.id, v.why);
  if (v.is === 'paid') await inTransaction(deps.pool, async (db) => {
    await db.query('SELECT 1 FROM businesses WHERE id = $1 FOR UPDATE', [p.business_id]);
    // Paystack may say it twice. Only the first time may touch the months already paid.
    if (!(await db.query(`SELECT 1 FROM plan_payments WHERE id = $1 AND status IN ('waiting','failed')`, [p.id])).rowCount) return;
    const months = await paidMonths(db, p.business_id, deps.payments!.test, now), up = movesUp(months, p.plan), from = up ? now : months.at(-1)?.ends_at ?? now;
    if (up) await db.query(`UPDATE plan_payments SET ends_at = $3, starts_at = least(starts_at, $3) WHERE business_id = $1 AND test = $2 AND status = 'paid' AND plan = 'growth' AND ends_at > $3`, [p.business_id, deps.payments!.test, now]);
    await db.query(
      `UPDATE plan_payments SET status = 'paid', failure = NULL, paid_at = $2, fee_cents = $3, starts_at = $4, ends_at = $4::timestamptz + interval '1 month' WHERE id = $1 AND status IN ('waiting','failed')`,
      [p.id, now, v.feeCents, from]);
  });
}
const failPlan = (db: Db, id: string, why: string) => db.query(`UPDATE plan_payments SET status = 'failed', failure = $2 WHERE id = $1 AND status = 'waiting'`, [id, why]);

const banksOf = new WeakMap<PaymentGateway, { at: number; list: Promise<Bank[]> }>();
function banks(deps: Deps) {
  const g = deps.payments!, kept = banksOf.get(g);
  if (kept && Date.now() - kept.at < DAY) return kept.list;
  const list = asked(deps, (x) => x.banks());
  list.catch(() => banksOf.delete(g));
  banksOf.set(g, { at: Date.now(), list });
  return list;
}
const details = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('mpesa'), accountNumber: phoneSchema }),
  z.object({ kind: z.literal('till'), accountNumber: z.string().trim().regex(/^\d{5,8}$/, 'Enter the till number. It has 5 to 8 digits.') }),
  z.object({ kind: z.literal('bank'), accountNumber: z.string().trim().regex(/^\d{6,20}$/, 'Enter the account number, using digits only.'), bankCode: z.string('Choose a bank.').min(1, 'Choose a bank.') }),
]);

export function payoutRoutes(deps: Deps, auth: Auth) {
  const r = Router(), user = requireUser(deps), gateway = deps.payments;
  const idOf = (v: unknown) => z.uuid().parse(v);
  const connected = () => { if (!gateway) throw new ApiError(409, 'PAYMENTS_CLOSED', 'Payments are not connected yet. Please try again later.'); return gateway; };

  /** The Payments page: how the business is paid and what it pays WashOut. Only the owner sees the whole account number. */
  const money = async (id: string, owner: boolean) => {
    const s = await settings(deps), test = gateway?.test ?? false, now = deps.now();
    const q = async (sql: string) => (await deps.pool.query(sql, [id, test])).rows;
    const [[payout], plans, months] = await Promise.all([
      q('SELECT kind, bank_code AS "bankCode", bank_name AS "bankName", account_number AS "accountNumber", updated_at AS "updatedAt" FROM payout_accounts WHERE business_id = $1 AND test = $2'),
      q(`SELECT id, reference, plan, amount_kes AS "amountKes", method, phone, status, CASE WHEN status = 'waiting' THEN checkout_url END AS "checkoutUrl", created_at AS "createdAt", paid_at AS "paidAt", starts_at AS "startsAt", ends_at AS "endsAt"
         FROM plan_payments WHERE business_id = $1 AND test = $2 ORDER BY created_at DESC LIMIT 24`),
      paidMonths(deps.pool, id, test, now),
    ]);
    if (payout && !owner) payout.accountNumber = `••• ${payout.accountNumber.slice(-3)}`;
    const names: PlanName[] = ['growth', 'pro'], last = months.at(-1);
    // The plan running now, until when, and the plan that follows when it is a different one.
    const change = months.findIndex((m) => m.plan !== months[0]!.plan), plan = months[0] ? { plan: months[0].plan, percent: months[0].percent, endsAt: months[change < 0 ? months.length - 1 : change - 1]!.ends_at, next: change < 0 ? null : months[change]!.plan } : null;
    return { connected: !!gateway, open: !!gateway && s.paymentsOpen, test, payout: payout ?? null, commissionPercent: s.commissionPercent, plan, planEndsAt: last?.ends_at ?? null, offers: names.flatMap((n) => offer(s, n, months, now) ?? []), plans: owner ? plans : [] };
  };
  /** One plan as this business would buy it today, or null when it is not sold. One month ahead is enough, so a second tap cannot buy a year. */
  const offer = (s: Settings, plan: PlanName, months: PaidMonth[], now: Date) => {
    const priceKes = plan === 'pro' ? s.proPlanKes : s.growthPlanKes, percent = plan === 'pro' ? 0 : s.growthPercent, up = movesUp(months, plan), ends = months.at(-1)?.ends_at;
    if (!priceKes) return null;
    const payKes = up ? Math.max(100, priceKes - unusedKes(months, now)) : priceKes;
    return { plan, priceKes, percent, payKes, startsAt: up || !ends ? null : ends, open: up || !ends || ends.getTime() - now.getTime() < 31 * DAY };
  };

  r.get('/business/:id/money', user, async (req, res) => {
    const id = idOf(req.params.id), m = await member(deps.pool, req, { business: id }, 'reports');
    const waiting = gateway && (await deps.pool.query(`SELECT * FROM plan_payments WHERE business_id = $1 AND status = 'waiting' AND test = $2`, [id, gateway.test])).rows[0] as PlanRow | undefined;
    if (waiting && !askedJustNow(deps, waiting.checked_at)) await checkPlan(deps, waiting).catch(() => {});
    res.json(await money(id, m.role === 'owner'));
  });

  r.get('/business/:id/payments', user, async (req, res) => {
    const id = idOf(req.params.id), { page } = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(req.query);
    await member(deps.pool, req, { business: id }, 'reports');
    const from = `FROM payments p JOIN bookings k ON k.id = p.booking_id JOIN business_locations l ON l.id = k.location_id WHERE l.business_id = $1 AND p.test = $2 AND p.status IN ('paid','refunding','refunded')`;
    const yours = 'p.amount_kes * 100 - p.commission_cents - coalesce(p.fee_cents, 0)', args = [id, gateway?.test ?? false];
    const [items, sums] = await Promise.all([
      deps.pool.query(`SELECT p.id, p.reference, k.id AS "bookingId", k.reference AS "bookingReference", k.registration, p.method, p.status, p.amount_kes AS "amountKes", p.commission_cents AS "commissionCents",
        coalesce(p.fee_cents, 0) AS "feeCents", ${yours} AS "yoursCents", p.subaccount_code IS NOT NULL AS direct, p.paid_at AS "paidAt" ${from} ORDER BY p.paid_at DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, args),
      deps.pool.query(`SELECT count(*)::int AS total, coalesce(sum(${yours}) FILTER (WHERE m), 0)::float8 AS "yoursCents", coalesce(sum(p.amount_kes) FILTER (WHERE m), 0)::int AS "paidKes",
        coalesce(sum(p.commission_cents) FILTER (WHERE m), 0)::float8 AS "commissionCents", coalesce(sum(p.fee_cents) FILTER (WHERE m), 0)::float8 AS "feeCents"
        FROM (SELECT p.*, p.status = 'paid' AND p.paid_at >= date_trunc('month', $3::timestamptz AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi' AS m ${from}) p`, [...args, deps.now()]),
    ]);
    const { total, ...month } = sums.rows[0];
    res.json({ items: items.rows, month, total, page, pageSize: PAGE });
  });

  // Where the money goes. Changing it needs a fresh code, because this is what a thief would change first.
  r.get('/business/:id/banks', user, async (req, res) => {
    await member(deps.pool, req, { business: idOf(req.params.id) }, 'money'); connected();
    res.json({ items: await banks(deps).catch(() => { throw new ApiError(502, 'PAYSTACK_DOWN', "We couldn't load the banks. Please try again."); }) });
  });
  r.post('/business/:id/payout/code', user, requirePhone, async (req, res) => {
    await member(deps.pool, req, { business: idOf(req.params.id) }, 'money'); connected();
    details.parse(req.body);
    res.json(await sendFreshCode(deps, auth, req));
  });
  r.put('/business/:id/payout', user, requirePhone, async (req, res) => {
    const id = idOf(req.params.id), d = details.parse(req.body), g = connected(), me = userOf(req);
    await member(deps.pool, req, { business: id }, 'money');
    const bank = d.kind === 'mpesa' ? { code: 'MPESA', name: 'M-Pesa' } : d.kind === 'till' ? { code: 'MPTILL', name: 'M-Pesa till' }
      : (await banks(deps).catch(() => [] as Bank[])).find((b) => b.code === d.bankCode);
    if (!bank) throw new ApiError(400, 'INVALID_INPUT', 'Choose a bank from the list.');
    // Paystack writes M-Pesa numbers the local way.
    const accountNumber = d.kind === 'mpesa' ? d.accountNumber.replace('+254', '0') : d.accountNumber;
    await useFreshCode(deps, auth, req);
    const { name } = (await deps.pool.query('SELECT name FROM businesses WHERE id = $1', [id])).rows[0];
    const code = await asked(deps, (x) => x.payoutAccount({ name, bankCode: bank.code, accountNumber })).catch((e) => {
      throw e instanceof Refused ? new ApiError(400, 'PAYOUT_REFUSED', "Paystack didn't accept this account. Check the number, then ask for a new code.") : new ApiError(502, 'PAYSTACK_DOWN', "We couldn't reach Paystack, so nothing changed. Please try again.");
    });
    await inTransaction(deps.pool, async (db) => {
      await db.query(
        `INSERT INTO payout_accounts (business_id, test, kind, bank_code, bank_name, account_number, subaccount_code, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (business_id, test) DO UPDATE SET kind = $3, bank_code = $4, bank_name = $5, account_number = $6, subaccount_code = $7, updated_by = $8, updated_at = $9`,
        [id, g.test, d.kind, bank.code, bank.name, accountNumber, code, me.id, deps.now()]);
      await audit(db, { actor: me.id, action: 'business.payout_changed', type: 'business', id, details: { to: bank.name, ending: accountNumber.slice(-3) } });
    });
    await deps.sms(me.phone!, `WashOut: ${name} is now paid to ${bank.name} ending ${accountNumber.slice(-3)}. If this was not you, contact support now.`).catch(() => {});
    res.json(await money(id, true));
  });

  // The monthly plans
  r.post('/business/:id/plan', user, requirePhone, async (req, res) => {
    const id = idOf(req.params.id), g = connected(), me = userOf(req);
    const input = z.object({ plan: z.enum(['growth', 'pro'], 'Choose a plan.'), method: z.enum(['mpesa', 'card']), phone: phoneSchema.optional(), expectedKes: z.number().int() }).parse(req.body);
    if (input.method === 'mpesa' && !input.phone) throw new ApiError(400, 'INVALID_INPUT', 'Enter your M-Pesa number.', { phone: 'Enter your M-Pesa number.' });
    await member(deps.pool, req, { business: id }, 'money');
    await rateLimit(deps, `plan:${id}`, 10, 600);
    const open = (await deps.pool.query(`SELECT * FROM plan_payments WHERE business_id = $1 AND status = 'waiting'`, [id])).rows[0] as PlanRow | undefined;
    if (open) await checkPlan(deps, open).catch(() => {});
    const s = await settings(deps), now = deps.now();
    const made = await inTransaction(deps.pool, async (db) => {
      if (!(await db.query('SELECT 1 FROM businesses WHERE id = $1 FOR UPDATE', [id])).rowCount) throw notFound('Business');
      const waiting = (await db.query(`SELECT id, method FROM plan_payments WHERE business_id = $1 AND status = 'waiting'`, [id])).rows[0];
      // A PIN request is still on the phone. An unfinished card page can be left for another way to pay.
      if (waiting?.method === 'mpesa') return null;
      const o = offer(s, input.plan, await paidMonths(db, id, g.test, now), now);
      if (!o) throw new ApiError(409, 'NO_PLAN', 'This plan is not offered right now.');
      if (!o.open) throw new ApiError(409, 'ALREADY_PAID', 'Next month is already paid.');
      const price = o.payKes;
      if (price !== input.expectedKes) throw new ApiError(409, 'PRICE_CHANGED', `The price is now KES ${price.toLocaleString('en-KE')}. Please check it before you pay.`);
      if (waiting) await failPlan(db, waiting.id, 'replaced');
      const reference = newChargeReference('WM');
      const row = (await db.query(`INSERT INTO plan_payments (reference, business_id, paid_by, amount_kes, method, phone, status, test, created_at, plan, commission_percent) VALUES ($1,$2,$3,$4,$5,$6,'waiting',$7,$8,$9,$10) RETURNING id`,
        [reference, id, me.id, price, input.method, input.method === 'mpesa' ? input.phone : null, g.test, now, o.plan, o.percent])).rows[0];
      return { id: row.id as string, reference, price };
    });
    if (made) {
      const out = await begin(deps, { reference: made.reference, amountKes: made.price, method: input.method, phone: input.phone, payer: `business-${id}` });
      if (out.failed) await failPlan(deps.pool, made.id, 'not_started');
      else if (out.url) await deps.pool.query('UPDATE plan_payments SET checkout_url = $2 WHERE id = $1', [made.id, out.url]);
    }
    res.status(made ? 201 : 200).json(await money(id, true));
  });
  return r;
}
