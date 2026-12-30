import { useState } from 'react';
import { ApiError, api, setAccess } from '../api.ts';
import { useMine } from '../business.tsx';
import { phone as showPhone, plural } from '../format.ts';
import { useSession } from '../session.tsx';
import type { Me } from '../types.ts';
import { Button, Dialog, Field, Note, Problem, useSave, useToast } from '../ui.tsx';
import { CodeForm } from './auth.tsx';

type Open = 'email' | 'phone' | 'password' | 'delete' | null;
export function Account() {
  const { me, setMe, signOut } = useSession(), save = useSave(), out = useSave(), others = useSave(), toast = useToast(), [name, setName] = useState(me?.fullName ?? ''), [open, setOpen] = useState<Open>(null);
  if (!me) return null;
  const close = () => setOpen(null), done = (m: Me, said: string) => { setMe(m); setOpen(null); toast(said); };
  return (
    <div className="account">
      <header className="page"><div><h1>Your account</h1><p>{[me.phone && showPhone(me.phone), me.email].filter(Boolean).join(' · ')}</p></div></header>
      <section className="card pad"><h2>Your name</h2><form className="narrow-form" onSubmit={(e) => { e.preventDefault(); save.run(async () => { setMe(await api('PUT', '/me', { fullName: name })); toast('Name saved'); }); }}>
        <Field label="Your name" value={name} onText={setName} maxLength={80} autoComplete="name" error={save.field('fullName')} /><Problem>{save.message}</Problem><Button type="submit" busy={save.busy} disabled={name.trim() === me.fullName}>Save</Button></form></section>

      <section className="card pad"><h2>How you sign in</h2><ul className="ways">
        <li><div><b>Phone number</b><p>{showPhone(me.phone ?? '')}</p></div><span className="chip good">Verified</span><Button kind="text" small aria-label="Change phone number" onClick={() => setOpen('phone')}>Change</Button></li>
        <li><div><b>Email</b><p>{me.email ?? 'Add one so you can still get in if you lose your phone'}</p></div>{me.email ? <span className="chip good">Verified</span> : <span className="chip wait">Not added</span>}
          <Button kind="text" small aria-label={me.email ? 'Change email' : undefined} onClick={() => setOpen('email')}>{me.email ? 'Change' : 'Add and verify'}</Button></li>
        <li><div><b>Password</b><p>{me.hasPassword ? 'Used with your email' : me.email ? 'Not set. You can sign in with your phone' : 'Verify your email first'}</p></div>
          <Button kind="text" small disabled={!me.email} aria-label={me.hasPassword ? 'Change password' : undefined} onClick={() => setOpen('password')}>{me.hasPassword ? 'Change' : 'Set password'}</Button></li>
      </ul></section>

      <section className="card pad"><h2>Signed-in devices</h2><p>Lost a phone, or used a shared computer? Sign out everywhere except here. This includes the WashOut app.</p>
        <div className="row"><Button kind="outline" busy={out.busy} onClick={() => out.run(signOut)}>Sign out</Button>
          <Button kind="outline" busy={others.busy} onClick={() => others.run(async () => { const { ended } = await api('POST', '/me/sign-out-others', {}); toast(ended ? `Signed out of ${plural(ended, 'other device')}` : "You weren't signed in anywhere else"); })}>Sign out other devices</Button></div>
        <Problem>{out.error?.message ?? others.error?.message}</Problem></section>

      <section className="card pad"><h2>Delete account</h2><p>Removes your name, contacts and sign-in details from WashOut for good.</p><div className="row"><Button kind="outline" className="red" onClick={() => setOpen('delete')}>Delete account</Button></div></section>

      {(open === 'email' || open === 'phone') && <Contact kind={open} me={me} onClose={close} onDone={done} />}
      {open === 'password' && <Password me={me} onClose={close} onDone={done} />}
      {open === 'delete' && <Delete me={me} onClose={close} />}
    </div>
  );
}

function Contact({ kind, me, onClose, onDone }: { kind: 'email' | 'phone'; me: Me; onClose: () => void; onDone: (m: Me, said: string) => void }) {
  const save = useSave(), [value, setValue] = useState(''), [sent, setSent] = useState<{ to: string; wait: number } | null>(null), email = kind === 'email';
  const send = async () => {
    const r = await api('POST', email ? '/me/email/request' : '/auth/otp/request', { [kind]: value });
    return { to: r[kind] as string, wait: r.resendAfterSeconds as number };
  };
  const check = async (code: string) => {
    const { tokens, ...m } = await api('PUT', `/me/${kind}`, { [kind]: sent!.to, code });
    if (tokens) setAccess(tokens.accessToken);
    onDone(m, email ? 'Email verified' : 'Phone number changed');
  };
  if (sent) {
    return <Dialog key="code" title={email ? 'Check your email' : 'Check your phone'} onClose={onClose}>
      <CodeForm to={email ? sent.to : showPhone(sent.to)} wait={sent.wait} action={email ? 'Verify email' : 'Verify phone'} onResend={send} onCode={check} />
      {email && <p className="muted">No email? Look in your spam folder. If another WashOut account uses this address, no code is sent.</p>}</Dialog>;
  }
  return (
    <Dialog key="enter" title={email ? (me.email ? 'Change email' : 'Add your email') : 'Change phone number'} sub="We'll send a code to check it's yours" onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save.run(async () => setSent(await send())); }}>
        <Field label={email ? 'Email' : 'New phone number'} type={email ? 'email' : 'tel'} value={value} onText={setValue} autoFocus autoComplete={email ? 'email' : 'tel'} error={save.field(kind)} />
        <Problem>{save.message}</Problem><Button type="submit" wide busy={save.busy} disabled={!value.trim()}>Send code</Button>
      </form>
    </Dialog>
  );
}

function Password({ me, onClose, onDone }: { me: Me; onClose: () => void; onDone: (m: Me, said: string) => void }) {
  const save = useSave(), [current, setCurrent] = useState(''), [password, setPassword] = useState('');
  return (
    <Dialog title={me.hasPassword ? 'Change password' : 'Set a password'} sub="Your other devices will be signed out" onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save.run(async () => {
        if (password.length < 8) throw new ApiError(400, 'INVALID_INPUT', '', { password: 'Use at least 8 characters for the password.' });
        onDone(await api('PUT', '/me/password', { password, ...(me.hasPassword && { current }) }), me.hasPassword ? 'Password changed' : 'Password set');
      }); }}>
        <input type="email" value={me.email ?? ''} readOnly hidden autoComplete="username" />
        {me.hasPassword && <Field label="Current password" type="password" value={current} onText={setCurrent} autoFocus autoComplete="current-password" hint={'Forgot it? Sign out and choose "Can\'t sign in?"'} error={save.field('current')} />}
        <Field label="New password" type="password" value={password} onText={setPassword} autoFocus={!me.hasPassword} autoComplete="new-password" hint="At least 8 characters" error={save.field('password')} />
        <Problem>{save.message}</Problem><Button type="submit" wide busy={save.busy} disabled={!password || (me.hasPassword && !current)}>Save password</Button>
      </form>
    </Dialog>
  );
}

function Delete({ me, onClose }: { me: Me; onClose: () => void }) {
  const { ended } = useSession(), mine = useMine(), save = useSave(), toast = useToast(), [sent, setSent] = useState<{ phone: string; resendAfterSeconds: number } | null>(null);
  const owned = mine.data?.businesses.filter((b) => b.role === 'owner').map((b) => b.name) ?? [], send = () => api('POST', '/me/delete/request', {});
  if (sent) {
    return <Dialog key="code" title="Enter the code to delete" sub="This can't be undone" onClose={onClose}>
      <CodeForm to={showPhone(sent.phone)} wait={sent.resendAfterSeconds} action="Delete my account" danger onResend={send} onCode={async (code) => { await api('POST', '/me/delete', { code }); ended(); toast('Your account was deleted'); }} /></Dialog>;
  }
  return (
    <Dialog key="ask" title="Delete your account?" sub="This can't be undone" onClose={onClose} footer={<><Problem>{save.error?.message}</Problem>
      <Button kind="danger" wide busy={save.busy} disabled={!mine.data} onClick={() => save.run(async () => setSent(await send()))}>Send code to {showPhone(me.phone ?? '')}</Button><Button kind="text" wide onClick={onClose}>Keep my account</Button></>}>
      {owned.length > 0 && <Note tone="warn"><b>{owned.join(' and ')} will close</b><br />Customers won't be able to find or book it, and your team will lose access.</Note>}
      <ul className="dots"><li>Your name, phone number, email and password are removed.</li><li>You'll be signed out everywhere, including the WashOut app, and your saved vehicles are removed.</li><li>Past bookings stay in the car wash's records, without your name or number.</li></ul>
    </Dialog>
  );
}
