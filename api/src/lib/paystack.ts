import { createHmac, timingSafeEqual } from 'node:crypto';

export type ChargeStatus = 'success' | 'failed' | 'open' | 'missing';
export interface Charge { status: ChargeStatus; amountCents?: number; currency?: string; feeCents?: number | null; message?: string }
export type RefundStatus = 'processed' | 'failed' | 'needs-attention' | 'open' | 'missing';

/** Pays the car wash directly. WashOut keeps the commission, and Paystack takes its fee from the car wash's part. */
export interface Split { subaccount: string; commissionCents: number }
export interface Bank { code: string; name: string }

/** What payments needs from a payment company. Tests use a pretend one. */
export interface PaymentGateway {
  /** True with a test key: everything works, but no money moves. */
  test: boolean;
  /** Asks for the M-Pesa PIN on the customer's phone. */
  promptMpesa(o: { reference: string; amountCents: number; email: string; phone: string; split?: Split }): Promise<void>;
  /** Makes a Paystack page where the customer types the card, and returns its address. */
  cardPage(o: { reference: string; amountCents: number; email: string; returnTo: string; split?: Split }): Promise<string>;
  banks(): Promise<Bank[]>;
  /** Saves where a business is paid and returns Paystack's code for it. */
  payoutAccount(o: { name: string; bankCode: string; accountNumber: string }): Promise<string>;
  find(reference: string): Promise<Charge>;
  /** Safe to repeat: the same refund reference is never paid out twice. */
  refund(o: { payment: string; reference: string; amountCents: number }): Promise<void>;
  findRefund(reference: string): Promise<RefundStatus>;
  /** Whether a message really came from Paystack. */
  genuine(body: Buffer, headers: Record<string, string | string[] | undefined>): boolean;
}
/** Paystack answered and said no. Any other error leaves it unknown whether the request went through. */
export class Refused extends Error {}

const same = (hex: string, expected: Buffer) => /^[0-9a-f]{128}$/.test(hex) && timingSafeEqual(Buffer.from(hex, 'hex'), expected);

export function paystack(o: { secretKey: string; webhookSecret?: string; fetch?: typeof fetch; now?: () => number }): PaymentGateway {
  const http = o.fetch ?? fetch, now = o.now ?? Date.now;
  async function call(method: string, path: string, body?: object, missingOk = false): Promise<any> {
    const res = await http(`https://api.paystack.co${path}`, {
      method, headers: { authorization: `Bearer ${o.secretKey}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json().catch(() => null) as any;
    if (res.ok && json?.status) return json.data;
    const message = String(json?.data?.message ?? json?.message ?? `HTTP ${res.status}`);
    if (missingOk && (res.status === 404 || /not found/i.test(message))) return null;
    if (res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408) throw new Refused(`Paystack: ${message}`);
    throw new Error(`Paystack: ${message}`);
  }
  const split = (s?: Split) => s && { subaccount: s.subaccount, transaction_charge: s.commissionCents, bearer: 'subaccount' };
  return {
    test: !o.secretKey.startsWith('sk_live_'),
    async promptMpesa(p) {
      const d = await call('POST', '/charge', { email: p.email, amount: p.amountCents, currency: 'KES', reference: p.reference, ...split(p.split), mobile_money: { phone: p.phone, provider: 'mpesa' } });
      if (d?.status === 'failed') throw new Refused(`Paystack: ${d.message ?? 'The request was declined'}`);
    },
    async cardPage(p) {
      const d = await call('POST', '/transaction/initialize', { email: p.email, amount: p.amountCents, currency: 'KES', reference: p.reference, ...split(p.split), channels: ['card'], callback_url: p.returnTo });
      return d.authorization_url as string;
    },
    async banks() {
      const all = await call('GET', '/bank?country=kenya&currency=KES&perPage=100') as { code: string; name: string; type: string }[];
      return all.filter((b) => b.type === 'kepss').map((b) => ({ code: b.code, name: b.name })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async payoutAccount(p) {
      // Paystack refuses edits to saved details, so every change makes new ones. Money already on its way is not touched.
      return (await call('POST', '/subaccount', { business_name: p.name, settlement_bank: p.bankCode, account_number: p.accountNumber, percentage_charge: 0 })).subaccount_code as string;
    },
    async find(reference) {
      const d = await call('GET', `/transaction/verify/${encodeURIComponent(reference)}`, undefined, true);
      if (!d) return { status: 'missing' };
      // "abandoned" only means not finished yet, so the caller decides how long to wait.
      const status = d.status === 'success' ? 'success' : ['failed', 'reversed'].includes(d.status) ? 'failed' : 'open';
      return { status, amountCents: d.amount, currency: d.currency, feeCents: d.fees ?? null, message: d.message || d.gateway_response || undefined };
    },
    async refund(p) {
      try { await call('POST', '/refund', { transaction: p.payment, reference: p.reference, amount: p.amountCents }); } catch (e) {
        if (!(e instanceof Refused && /already exists/i.test(e.message))) throw e;
      }
    },
    async findRefund(reference) {
      const d = await call('GET', `/refund?reference=${encodeURIComponent(reference)}`, undefined, true), r = Array.isArray(d) ? d[0] : d;
      return !r ? 'missing' : ['processed', 'failed', 'needs-attention'].includes(r.status) ? r.status : 'open';
    },
    genuine(body, headers) {
      const text = (n: string) => String(headers[n] ?? '');
      if (o.webhookSecret && headers['paystack-signature']) {
        const parts = text('paystack-signature').split(',').map((x) => x.trim()), t = parts.find((x) => x.startsWith('t='))?.slice(2) ?? '';
        if (!/^\d+$/.test(t) || Math.abs(now() / 1000 - Number(t)) > 300) return false;
        const expected = createHmac('sha512', o.webhookSecret).update(`${t}.`).update(body).digest();
        return parts.some((x) => x.startsWith('v1=') && same(x.slice(x.indexOf(':') + 1), expected));
      }
      return same(text('x-paystack-signature'), createHmac('sha512', o.secretKey).update(body).digest());
    },
  };
}
