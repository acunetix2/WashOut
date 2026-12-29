import { z } from 'zod';

/** Accepts 07.., 01.., 7.., 254.. and +254.. and returns +254XXXXXXXXX, or null. */
export function normalizeKenyanPhone(input: string): string | null {
  const m = /^(?:\+?254|0)?([17]\d{8})$/.exec(input.replace(/[\s()-]/g, ''));
  return m ? `+254${m[1]}` : null;
}
export const phoneSchema = z.string().max(30).transform((v, ctx) => {
  const phone = normalizeKenyanPhone(v);
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'Enter a Kenyan mobile number, like 0712 345 678.' });
    return z.NEVER;
  }
  return phone;
});
