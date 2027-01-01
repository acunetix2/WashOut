/** Every WashOut email: an orange bar, the logo, one message on a white card. Written once, sent as HTML and plain text. */
export interface Mail {
  subject: string;
  title: string;
  intro: string;
  code?: { value: string; minutes: number };
  sections: { title: string; text: string }[];
}
export const SUPPORT_EMAIL = 'support@washout.online';
const LOGO = 'https://media.washout.online/brand/email-logo.png';
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:Figtree,'Segoe UI',Arial,sans-serif";

export function render(mail: Mail, o: { to: string; supportPhone?: string; year: number }) {
  const help = `Need help? ${o.supportPhone ? `Call WashOut on ${o.supportPhone} or write` : 'Write'} to ${SUPPORT_EMAIL}.`;
  const sent = `Sent to ${o.to} because this address was entered in WashOut.`;
  const text = [
    mail.title, mail.intro,
    mail.code && `Your WashOut code is ${mail.code.value}. It expires in ${mail.code.minutes} minutes. Do not share it.`,
    ...mail.sections.map((s) => `${s.title}\n${s.text}`), help, sent,
  ].filter(Boolean).join('\n\n');

  const p = (s: string) => `<p style="margin:0 0 16px;${FONT};font-size:15px;line-height:23px;color:#43496B">${escape(s)}</p>`;
  // Mail apps need tables and inline styles. Gmail and Outlook drop most other CSS.
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(mail.subject)}</title></head>
<body style="margin:0;padding:0;background:#F3F5FB">
<div style="display:none;max-height:0;overflow:hidden">${escape(mail.intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5FB"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#FFFFFF">
<tr><td style="height:6px;background:#FF8500;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:28px 32px 16px">
<img src="${LOGO}" width="168" height="44" alt="WashOut" style="display:block;border:0;margin:0 0 28px;${FONT};font-size:22px;font-weight:700;color:#00143B">
<h1 style="margin:0 0 12px;${FONT};font-size:22px;line-height:29px;font-weight:700;color:#00143B">${escape(mail.title)}</h1>
${p(mail.intro)}${mail.code ? `
<p style="margin:28px 0 8px;text-align:center;${FONT};font-size:34px;line-height:40px;font-weight:700;letter-spacing:6px;color:#00143B">${escape(mail.code.value)}</p>
<p style="margin:0 0 28px;text-align:center;${FONT};font-size:13px;line-height:19px;color:#5C6485">Expires in ${mail.code.minutes} minutes. Do not share it with anyone.</p>` : ''}
${mail.sections.map((s) => `<h2 style="margin:24px 0 6px;${FONT};font-size:16px;line-height:22px;font-weight:700;color:#00143B">${escape(s.title)}</h2>${p(s.text)}`).join('\n')}
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px"><tr><td align="center" style="padding:20px 32px;${FONT};font-size:12px;line-height:19px;color:#5C6485">
${escape(help)}<br>${escape(sent)}<br>&copy; ${o.year} WashOut
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject: mail.subject, text, html };
}

const ignore = { title: "Didn't ask for this?", text: 'You can ignore this email. Nobody can use the code without access to your inbox.' };
type CodeKind = 'sign-in' | 'forget-password' | 'change-email';
const CODES: Record<CodeKind, Pick<Mail, 'subject' | 'title' | 'intro'>> = {
  'sign-in': { subject: 'Your WashOut code', title: 'Your WashOut code', intro: 'Enter this code in WashOut to continue:' },
  'forget-password': { subject: 'Reset your WashOut password', title: 'Reset your password', intro: 'Enter this code in WashOut to choose a new password:' },
  'change-email': { subject: 'Confirm your email for WashOut', title: 'Confirm your email', intro: 'Enter this code in WashOut to add this email to your account:' },
};
export const codeMail = (kind: string, value: string, minutes: number): Mail =>
  ({ ...(CODES[kind as CodeKind] ?? CODES['sign-in']), code: { value, minutes }, sections: [ignore] });

export const alreadyJoinedMail: Mail = {
  subject: 'You already have a WashOut account', title: 'You already have an account',
  intro: 'Someone tried to create a WashOut account with this email, but you already have one.',
  sections: [
    { title: 'If this was you', text: 'Sign in with this email, or choose "Forgot password" to set a new password.' },
    { title: 'If this was not you', text: 'You do not need to do anything. Your account has not changed.' },
  ],
};
export const passwordChangedMail: Mail = {
  subject: 'Your WashOut password was changed', title: 'Your password was changed',
  intro: 'You can now sign in to WashOut with this email and your new password. Your other phones and computers were signed out.',
  sections: [{ title: 'If this was not you', text: 'Set a new password from the sign-in page, then contact WashOut support.' }],
};
export const accountDeletedMail: Mail = {
  subject: 'Your WashOut account was deleted', title: 'Your account was deleted',
  intro: 'Your name, phone number, email and sign-in details have been removed from WashOut. This cannot be undone.',
  sections: [
    { title: 'What stays', text: 'Car washes keep the records of past bookings, without your name or phone number.' },
    { title: 'If this was not you', text: 'Contact WashOut support straight away.' },
  ],
};
export const emailChangedMail: Mail = {
  subject: 'Your WashOut email was changed', title: 'Your email was changed',
  intro: 'Your WashOut account now uses a different email address. This one no longer signs you in.',
  sections: [{ title: 'If this was not you', text: 'Contact WashOut support straight away so we can help you secure your account.' }],
};
