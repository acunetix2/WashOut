import { ArrowLeft } from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError, api, setAccess } from '../api.ts';
import { phone as showPhone } from '../format.ts';
import { useSession } from '../session.tsx';
import { Button, Field, Logo, Problem, Reveal, useSave } from '../ui.tsx';

const isEmail = (v: string) => /[a-z@]/i.test(v);
const submit = (f: () => void) => (e: FormEvent) => { e.preventDefault(); f(); };

export function AuthLayout({ title, sub, children, back }: { title: string; sub?: ReactNode; children: ReactNode; back?: () => void }) {
  return (
    <main className="auth">
      <div className="auth-art"><Logo light suffix /><p>Bookings, walk-ins, bays and your team in one place.</p></div>
      <section className="auth-form"><div className="auth-in" key={title}>
        <div className="auth-logo"><Logo light suffix /></div>
        {back && <button type="button" className="back" onClick={back}><ArrowLeft size={20} weight="bold" aria-hidden /> Back</button>}
        <h1><Reveal text={title} /></h1>{sub && <p className="sub">{sub}</p>}{children}
      </div></section>
    </main>
  );
}

/** Six digits, sent as soon as the last one is typed. */
function CodeForm({ to, wait, onCode, onResend, action }: { to: string; wait: number; onCode: (code: string) => Promise<unknown>; onResend: () => Promise<unknown>; action: string }) {
  const [code, setCode] = useState(''), [left, setLeft] = useState(wait), save = useSave(), again = useSave();
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  const go = (c: string) => save.run(() => onCode(c)).then((ok) => { if (!ok) setCode(''); });
  return (
    <form onSubmit={submit(() => go(code))}>
      <Field label="6-digit code" hint={`Sent to ${to}`} error={save.error?.message} value={code} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="code" disabled={save.busy}
        onText={(v) => { const d = v.replace(/\D/g, ''); setCode(d); if (d.length === 6) go(d); }} />
      <Button type="submit" wide busy={save.busy} disabled={code.length < 6}>{action}</Button>
      <Problem>{again.error?.message}</Problem>
      <Button kind="text" wide busy={again.busy} disabled={left > 0} onClick={() => again.run(async () => { await onResend(); setLeft(60); })}>{left > 0 ? `Send again in ${left}s` : 'Send a new code'}</Button>
    </form>
  );
}

const CLIENT = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
/** Google's own button; browsers only give the sign-in token to it. */
function Google() {
  const box = useRef<HTMLDivElement>(null), { signedIn } = useSession(), save = useSave(), { run } = save;
  const use = useCallback((idToken: string) => run(async () => signedIn(await api('POST', '/auth/google', { idToken }))), [run, signedIn]);
  const latest = useRef(use); latest.current = use;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!CLIENT) return;
    const draw = () => {
      const g = (window as any).google?.accounts?.id;
      if (!g || !box.current) return;
      g.initialize({ client_id: CLIENT, callback: (r: { credential: string }) => latest.current(r.credential) });
      g.renderButton(box.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(400, box.current.clientWidth) });
    };
    if ((window as any).google?.accounts?.id) return draw();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = draw; s.onerror = () => setFailed(true);
    document.head.append(s);
  }, []);
  if (!CLIENT || failed) return null;
  return <><div className="or"><span>OR</span></div><div ref={box} className="google" /><Problem>{save.error?.message}</Problem></>;
}

export function SignIn() {
  const { signedIn } = useSession(), save = useSave();
  const [who, setWho] = useState(''), [password, setPassword] = useState(''), [sent, setSent] = useState<{ phone: string; resendAfterSeconds: number } | null>(null);
  const email = isEmail(who);
  if (sent) {
    return (
      <AuthLayout title="Check your phone" back={() => setSent(null)}>
        <CodeForm to={showPhone(sent.phone)} wait={sent.resendAfterSeconds} action="Sign in" onResend={() => api('POST', '/auth/otp/request', { phone: sent.phone })}
          onCode={async (code) => signedIn(await api('POST', '/auth/otp/verify', { phone: sent.phone, code }))} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Welcome back" sub="Sign in to run your car wash">
      <form noValidate onSubmit={submit(() => save.run(async () => {
        if (email) signedIn(await api('POST', '/auth/email/sign-in', { email: who, password }));
        else setSent(await api('POST', '/auth/otp/request', { phone: who }));
      }))}>
        <Field label="Phone number or email" value={who} onText={setWho} autoComplete="username" autoFocus error={save.field('phone') ?? save.field('email')} />
        {email && <Field label="Password" type="password" value={password} onText={setPassword} autoComplete="current-password" error={save.field('password')} />}
        <Link className="right" to="/recover">Can't sign in?</Link>
        <Problem>{save.message}</Problem>
        <Button type="submit" wide busy={save.busy} disabled={!who.trim()}>{email || !who ? 'Sign in' : 'Send code'}</Button>
      </form>
      <Google />
      <p className="switch-to">New to WashOut? <Link to="/create-account">Create account</Link></p>
    </AuthLayout>
  );
}

const Privacy = ({ on, set, error }: { on: boolean; set: (v: boolean) => void; error?: string }) => (
  <div className={`field${error ? ' bad' : ''}`}>
    <label className="check"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>I accept the privacy notice</span></label>
    <details><summary>What WashOut stores</summary><p>Your name, phone number and email, to sign you in and show your team who made each change. Your business details, to review your car wash and show it to customers. Your password is stored only as a scrambled copy that cannot be read back.</p></details>
    {error && <p className="error">{error}</p>}
  </div>
);

export function CreateAccount() {
  const { signedIn } = useSession(), save = useSave();
  const [who, setWho] = useState(''), [fullName, setName] = useState(''), [password, setPassword] = useState(''), [ok, setOk] = useState(false);
  const [step, setStep] = useState<{ to: string; wait: number } | null>(null);
  const email = isEmail(who);
  const send = async () => {
    const r = await api('POST', email ? '/auth/email/sign-up' : '/auth/otp/request', email ? { email: who } : { phone: who });
    return { to: (r.email ?? r.phone) as string, wait: r.resendAfterSeconds as number };
  };
  if (step) {
    return (
      <AuthLayout title={email ? 'Check your email' : 'Check your phone'} back={() => setStep(null)}>
        <CodeForm to={email ? step.to : showPhone(step.to)} wait={step.wait} action="Create account" onResend={send} onCode={async (code) => {
          if (email) return signedIn(await api('POST', '/auth/email/sign-up/verify', { email: step.to, code, fullName, password, acceptPrivacy: true }));
          const r = await api('POST', '/auth/otp/verify', { phone: step.to, code });
          // Someone who already books washes with this phone keeps their name.
          if (!r.user.fullName) { setAccess(r.accessToken); r.user = await api('PUT', '/me', { fullName, acceptPrivacy: true }); }
          signedIn(r);
        }} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Grow your car wash" sub="Create an account, then register your business">
      <form noValidate onSubmit={submit(() => save.run(async () => {
        const fields: Record<string, string> = {};
        if (fullName.trim().length < 2) fields.fullName = 'Enter your name.';
        if (email && password.length < 8) fields.password = 'Use at least 8 characters for the password.';
        if (!ok) fields.acceptPrivacy = 'Please accept the privacy notice to continue.';
        if (Object.keys(fields).length) throw new ApiError(400, 'INVALID_INPUT', 'Check your details.', fields);
        setStep(await send());
      }))}>
        <Field label="Your name" value={fullName} onText={setName} autoComplete="name" autoFocus maxLength={80} error={save.field('fullName')} />
        <Field label="Phone number or email" value={who} onText={setWho} autoComplete="username" error={save.field('phone') ?? save.field('email')} />
        {email && <Field label="Password" type="password" value={password} onText={setPassword} autoComplete="new-password" hint="At least 8 characters" error={save.field('password')} />}
        <Privacy on={ok} set={setOk} error={save.field('acceptPrivacy')} />
        <Problem>{save.message}</Problem>
        <Button type="submit" wide busy={save.busy} disabled={!who.trim()}>Create account</Button>
      </form>
      <Google />
      <p className="switch-to">Already have an account? <Link to="/sign-in">Sign in</Link></p>
    </AuthLayout>
  );
}

export function Recover() {
  const { signedIn } = useSession(), nav = useNavigate(), save = useSave();
  const [purpose, setPurpose] = useState<'password' | 'sign-in' | null>(null), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [wait, setWait] = useState(0);
  const request = async () => { const r = await api('POST', '/auth/recovery/request', { email, purpose }); setWait(r.resendAfterSeconds); };
  if (!purpose) {
    return (
      <AuthLayout title="Can't sign in?" sub="Both options need the email on your account" back={() => nav('/sign-in')}>
        <div className="stack"><Button wide onClick={() => setPurpose('password')}>Set a new password</Button><Button wide kind="outline" onClick={() => setPurpose('sign-in')}>I lost my phone number</Button></div>
        <p className="sub small">No email on your account? Sign in with your phone number, or contact WashOut support.</p>
      </AuthLayout>
    );
  }
  if (wait) {
    return (
      <AuthLayout title="Check your email" sub="If this email has an account, the code is on its way" back={() => setWait(0)}>
        <CodeForm to={email} wait={wait} action="Continue" onResend={request} onCode={async (code) =>
          signedIn(await (purpose === 'password' ? api('POST', '/auth/recovery/password', { email, code, password }) : api('POST', '/auth/recovery/sign-in', { email, code })))} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={purpose === 'password' ? 'Set a new password' : 'Sign in with your email'} back={() => setPurpose(null)}>
      <form noValidate onSubmit={submit(() => save.run(async () => {
        if (purpose === 'password' && password.length < 8) throw new ApiError(400, 'INVALID_INPUT', '', { password: 'Use at least 8 characters for the password.' });
        await request();
      }))}>
        <Field label="Email" type="email" value={email} onText={setEmail} autoComplete="email" autoFocus error={save.field('email')} />
        {purpose === 'password' && <Field label="New password" type="password" value={password} onText={setPassword} autoComplete="new-password" hint="At least 8 characters" error={save.field('password')} />}
        <Problem>{save.message}</Problem>
        <Button type="submit" wide busy={save.busy} disabled={!email}>Send code</Button>
      </form>
    </AuthLayout>
  );
}

/** Google accounts may lack a name or phone. The business and its team need both. */
export function FinishAccount() {
  const { me, setMe, signOut } = useSession(), save = useSave();
  const [fullName, setName] = useState(me?.suggestedName ?? ''), [ok, setOk] = useState(false), [phone, setPhone] = useState(''), [sent, setSent] = useState<{ phone: string; resendAfterSeconds: number } | null>(null);
  if (!me) return <Navigate to="/sign-in" replace />;
  const out = <Button kind="text" wide onClick={() => save.run(signOut)}>Sign out</Button>;
  if (!me.fullName) {
    return (
      <AuthLayout title="What's your name?" sub="Your team sees it next to the changes you make">
        <form onSubmit={submit(() => save.run(async () => { if (!ok) throw new ApiError(400, 'X', '', { acceptPrivacy: 'Please accept the privacy notice to continue.' }); setMe(await api('PUT', '/me', { fullName, acceptPrivacy: true })); }))}>
          <Field label="Your name" value={fullName} onText={setName} autoComplete="name" autoFocus maxLength={80} error={save.field('fullName')} />
          <Privacy on={ok} set={setOk} error={save.field('acceptPrivacy')} /><Problem>{save.message}</Problem>
          <Button type="submit" wide busy={save.busy} disabled={!fullName.trim()}>Continue</Button>{out}
        </form>
      </AuthLayout>
    );
  }
  if (sent) {
    return (
      <AuthLayout title="Check your phone" back={() => setSent(null)}>
        <CodeForm to={showPhone(sent.phone)} wait={sent.resendAfterSeconds} action="Verify phone" onResend={() => api('POST', '/auth/otp/request', { phone: sent.phone })} onCode={async (code) => {
          const { tokens, ...m } = await api('PUT', '/me/phone', { phone: sent.phone, code });
          if (tokens) setAccess(tokens.accessToken);
          setMe(m);
        }} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Add your phone number" sub="Needed to register a business or join a team">
      <form onSubmit={submit(() => save.run(async () => setSent(await api('POST', '/auth/otp/request', { phone }))))}>
        <Field label="Phone number" type="tel" value={phone} onText={setPhone} autoComplete="tel" autoFocus error={save.field('phone')} />
        <Problem>{save.message}</Problem>
        <Button type="submit" wide busy={save.busy} disabled={!phone.trim()}>Send code</Button>{out}
      </form>
    </AuthLayout>
  );
}
