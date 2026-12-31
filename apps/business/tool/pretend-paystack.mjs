// Loaded into the walkthrough's API, so no walkthrough talks to Paystack. Charges are approved after a few seconds.
import { bank, pretend } from '../../../api/test/pretendPaystack.ts';
const real = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!String(url).startsWith('https://api.paystack.co/')) return real(url, o);
  const r = await pretend(url, o), b = o.body && JSON.parse(o.body), c = b?.reference && bank.charges.get(b.reference);
  if (c && o.method === 'POST') setTimeout(() => Object.assign(c, { status: 'success', fees: Math.round(c.amount * 0.015) }), 6000);
  return r;
};
