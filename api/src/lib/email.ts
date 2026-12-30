import type { EmailSender } from './context.ts';

export const consoleEmail: EmailSender = async (to, subject, text) => { console.log(`[email to ${to}] ${subject}: ${text.replaceAll('\n', ' ')}`); };

export interface ResendOptions { apiKey: string; from: string; endpoint?: string }
/** Resend (resend.com/docs). Failed sends are not retried; callers log them and people can ask for a new code. */
export function resendEmail(o: ResendOptions): EmailSender {
  return async (to, subject, text, html) => {
    const res = await fetch(o.endpoint ?? 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${o.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: o.from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return void await res.body?.cancel();
    const body = await res.json().catch(() => null) as { name?: unknown; message?: unknown } | null;
    throw new Error(`Resend refused the email (HTTP ${res.status}, ${body?.name ?? 'no code'}): ${body?.message ?? 'no reason given'}`);
  };
}
