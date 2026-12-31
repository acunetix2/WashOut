import type { SmsSender } from './context.ts';

export const consoleSms: SmsSender = async (phone, text) => { console.log(`[sms to ${phone}] ${text}`); };

export interface MobileSasaOptions { token: string; senderId: string; endpoint?: string }
/**
 * Mobile Sasa (docs.mobilesasa.com/sms/send). A failed send is never retried here: after a timeout the
 * message may still arrive, and a retry could be billed twice.
 */
export function mobileSasaSms(o: MobileSasaOptions): SmsSender {
  return async (phone, text) => {
    const res = await fetch(o.endpoint ?? 'https://api.mobilesasa.com/v1/send/message', {
      method: 'POST',
      headers: { authorization: `Bearer ${o.token}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ senderID: o.senderId, phone, message: text }),
      signal: AbortSignal.timeout(10_000),
    });
    // Refusals carry their reason in the body, so the HTTP status alone is not enough.
    const body = await res.json().catch(() => null) as { status?: unknown; responseCode?: unknown; message?: unknown } | null;
    if (!res.ok || body?.status !== true) {
      throw new Error(`Mobile Sasa refused the message (HTTP ${res.status}, code ${body?.responseCode ?? 'none'}): ${body?.message ?? 'no reason given'}`);
    }
  };
}

/** What is left to send with, as Mobile Sasa reports it. */
export const mobileSasaBalance = (token: string) => async () => {
  const res = await fetch('https://api.mobilesasa.com/v1/get-balance', { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  const body = await res.json().catch(() => null) as { balance?: unknown } | null;
  if (!res.ok || !['string', 'number'].includes(typeof body?.balance)) throw new Error(`Mobile Sasa did not give a balance (HTTP ${res.status})`);
  return String(body!.balance);
};

/** Callers hide the reason from customers, so it is logged here, without the number or the text. */
export const logFailures = (send: SmsSender): SmsSender => async (phone, text) => {
  try { await send(phone, text); } catch (e) {
    console.error('sms', e instanceof Error ? e.message : e);
    throw e;
  }
};
