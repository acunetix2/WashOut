export const KEY = 'sk_test_pretend', HOOK = 'whsec_pretend';
/** A pretend Paystack that answers the way its documentation shows. */
export const bank = { charges: new Map<string, any>(), refunds: new Map<string, any>(), accounts: [] as any[], calls: [] as string[], refuse: '', down: false };
export const pretend = (async (url: string, o: RequestInit) => {
  const { pathname, searchParams } = new URL(url), b = o.body ? JSON.parse(String(o.body)) : null;
  bank.calls.push(`${o.method} ${pathname}`);
  const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status });
  if (bank.down) throw new TypeError('fetch failed');
  if (pathname === '/charge' || pathname === '/transaction/initialize') {
    if (bank.refuse) return reply(400, { status: false, message: bank.refuse });
    bank.charges.set(b.reference, { status: b.mobile_money ? 'pay_offline' : 'abandoned', amount: b.amount, currency: b.currency, sent: b });
    return reply(200, { status: true, data: b.mobile_money ? { status: 'pay_offline' } : { authorization_url: `https://checkout.paystack.com/${b.reference}` } });
  }
  if (pathname.startsWith('/transaction/verify/')) {
    const c = bank.charges.get(pathname.split('/').at(-1)!);
    return c ? reply(200, { status: true, data: c }) : reply(400, { status: false, message: 'Transaction reference not found.' });
  }
  if (pathname === '/bank') return reply(200, { status: true, data: [{ code: '68', name: 'Equity Bank', type: 'kepss' }, { code: 'MPESA', name: 'M-PESA', type: 'mobile_money' }, { code: '03', name: 'Absa Bank Kenya Plc', type: 'kepss' }] });
  if (pathname === '/subaccount') {
    if (bank.refuse) return reply(400, { status: false, message: bank.refuse });
    bank.accounts.push(b);
    return reply(201, { status: true, data: { subaccount_code: `ACCT_${bank.accounts.length}` } });
  }
  if (o.method === 'POST') {
    if (bank.refunds.has(b.reference)) return reply(400, { status: false, message: `A refund with reference ${b.reference} already exists` });
    bank.refunds.set(b.reference, { status: 'pending', ...b });
    return reply(200, { status: true, data: {} });
  }
  const f = bank.refunds.get(searchParams.get('reference')!);
  return reply(200, { status: true, data: f ? [f] : [] });
}) as typeof fetch;
