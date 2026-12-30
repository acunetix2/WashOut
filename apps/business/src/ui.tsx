import { Eye, EyeSlash, WarningCircle, WifiSlash, X, type Icon } from '@phosphor-icons/react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ApiError, messageOf } from './api.ts';
import { STATUS } from './format.ts';
import type { Status } from './types.ts';

export function Logo({ light, suffix }: { light?: boolean; suffix?: boolean | string }) {
  const sub = suffix === true ? 'Business' : suffix;
  return (
    <span className={`logo${light ? ' light' : ''}`} role="img" aria-label={sub ? `WashOut ${sub}` : 'WashOut'}>
      <svg viewBox="0 0 825 365" aria-hidden="true"><path fill="#FF8500" d="M196 101C300 35 400 5 495 5C690 5 819 100 819 200C819 245 800 280 770 302C775 150 640 43 455 43C360 43 270 65 196 101Z" />
        <g fill="currentColor"><path d="M6 320C4 220 30 150 160 140C185 138 200 139 221 138C290 90 330 76 405 76C500 76 570 95 636 132C500 148 400 158 300 159C250 160 210 160 175 164C60 176 28 215 28 312Z" /><path d="M75 307C150 225 290 176 480 175L689 176L655 230C440 226 250 250 75 307Z" /><path d="M703 210C712 245 747 272 747 311C747 337 726 357 700 357C674 357 653 337 653 311C653 272 694 245 703 210Z" /></g></svg>
      <span aria-hidden="true" className="word">Wash<b>Out</b>{sub && <small>{sub}</small>}</span>
    </span>
  );
}

/** The same water-drop loader as the customer app: the drop fills while the arc goes round. */
export function Loader({ size = 56, label = 'Loading' }: { size?: number; label?: string }) {
  const clip = useId();
  return (
    <svg className="loader" width={size} height={size} viewBox="0 0 56 56" role="status" aria-label={label}>
      <circle cx="28" cy="28" r="25" className="track" /><path d="M28 3a25 25 0 0 1 25 25" className="arc" />
      <clipPath id={clip}><path d="M28 13c3 7 10 12 10 20a10 10 0 0 1-20 0c0-8 7-13 10-20Z" /></clipPath>
      <g clipPath={`url(#${clip})`}><rect x="16" y="12" width="24" height="32" className="drop" /><path className="water" d="M4 30q6-4 12 0t12 0 12 0 12 0v30H4Z" /></g>
    </svg>
  );
}

type Kind = 'primary' | 'outline' | 'soft' | 'text' | 'danger';
export function Button({ kind = 'primary', busy, icon: I, children, wide, small, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean; icon?: Icon; wide?: boolean; small?: boolean }) {
  return (
    <button type="button" {...p} className={`btn ${kind}${wide ? ' wide' : ''}${small ? ' small' : ''} ${className}`} disabled={p.disabled || busy} aria-busy={busy || undefined}>
      {busy ? <Loader size={24} label="Working" /> : I && <I size={20} weight="bold" aria-hidden />}<span>{children}</span>
    </button>
  );
}
export const IconButton = ({ icon: I, label, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: Icon; label: string }) =>
  <button type="button" {...p} className="icon-btn" aria-label={label} title={label}><I size={22} aria-hidden /></button>;

interface FieldProps { label: string; hint?: ReactNode; error?: string | null }
function Wrap({ label, hint, error, id, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={`field${error ? ' bad' : ''}`}>
      <label htmlFor={id}>{label}</label>{children}
      {(error || hint) && <p id={`${id}-note`} className={error ? 'error' : 'hint'}>{error || hint}</p>}
    </div>
  );
}
const described = (id: string, p: FieldProps) => ({ id, 'aria-describedby': p.error || p.hint ? `${id}-note` : undefined, 'aria-invalid': p.error ? true : undefined });
export function Field({ label, hint, error, onText, unit, ...p }: FieldProps & InputHTMLAttributes<HTMLInputElement> & { onText?: (v: string) => void; unit?: string }) {
  const id = useId(), [show, setShow] = useState(false), secret = p.type === 'password';
  return (
    <Wrap {...{ label, hint, error, id }}>
      <div className="box">
        <input {...p} {...described(id, { label, hint, error })} type={secret && show ? 'text' : p.type} onChange={(e) => onText?.(e.target.value)} />
        {unit && <span className="unit">{unit}</span>}
        {secret && <IconButton icon={show ? EyeSlash : Eye} label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} />}
      </div>
    </Wrap>
  );
}
/** Six boxes drawn over one real input, so pasting, SMS autofill and screen readers work as for any field. */
export function CodeField({ label, hint, error, value, onText, busy }: FieldProps & { value: string; onText: (v: string) => void; busy?: boolean }) {
  const id = useId(), now = Math.min(value.length, 5);
  return (
    <Wrap {...{ label, hint, error, id }}>
      <div className="code">
        {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden className={i === now ? 'now' : undefined}>{value[i]}</span>)}
        <input {...described(id, { label, hint, error })} value={value} readOnly={busy} autoFocus inputMode="numeric" autoComplete="one-time-code" onChange={(e) => onText(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onSelect={(e) => { const t = e.currentTarget, end = t.value.length; if (t.selectionStart === t.selectionEnd && t.selectionEnd !== end) t.setSelectionRange(end, end); }} />
      </div>
    </Wrap>
  );
}
export function Select({ label, hint, error, onText, children, ...p }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { onText: (v: string) => void }) {
  const id = useId();
  return <Wrap {...{ label, hint, error, id }}><select {...p} {...described(id, { label, hint, error })} onChange={(e) => onText(e.target.value)}>{children}</select></Wrap>;
}
export function TextArea({ label, hint, error, value, onText, max }: FieldProps & { value: string; onText: (v: string) => void; max: number }) {
  const id = useId();
  return <Wrap {...{ label, hint, error, id }}><textarea {...described(id, { label, hint, error })} rows={3} maxLength={max} value={value} onChange={(e) => onText(e.target.value)} /></Wrap>;
}
export function Switch({ label, on, onChange, disabled }: { label: ReactNode; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <label className="switch"><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden /><span>{label}</span></label>;
}
export function Choices<T extends string>({ legend, value, options, onChange }: { legend: string; value: T; options: { value: T; label: string; note?: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className="choices"><legend>{legend}</legend>
      {options.map((o) => <label key={o.value} className="choice"><input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} /><span><b>{o.label}</b>{o.note && <small>{o.note}</small>}</span></label>)}
    </fieldset>
  );
}
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="tabs" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>;
}

export const Chip = ({ status }: { status: Status }) => <span className={`chip ${STATUS[status].tone}`}>{STATUS[status].label}</span>;
export const Problem = ({ children }: { children: ReactNode }) => children ? <p className="problem" role="alert"><WarningCircle size={20} weight="fill" aria-hidden /><span>{children}</span></p> : null;
export const Note = ({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'good' }) => <div className={`note ${tone}`}>{children}</div>;

export function Empty({ icon: I, title, children, action }: { icon: Icon; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><span className="disc"><I size={32} weight="fill" aria-hidden /></span><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
}
/** Loading, error and offline in one place. Shows older data with a warning rather than hiding it. */
export function Load<T>({ q, children, rows = 4 }: { q: { data?: T; error: unknown; isFetching: boolean; refetch: () => unknown }; children: (d: T) => ReactNode; rows?: number }) {
  if (q.data !== undefined) return <>{q.error && !(q.error instanceof ApiError && q.error.code === 'OFFLINE') ? <Problem>Couldn't refresh. This may be out of date.</Problem> : null}{children(q.data)}</>;
  if (q.error) {
    const offline = q.error instanceof ApiError && q.error.code === 'OFFLINE';
    return <Empty icon={offline ? WifiSlash : WarningCircle} title={offline ? "You're offline" : "Couldn't load this"} action={<Button busy={q.isFetching} onClick={() => q.refetch()}>Try again</Button>}>{messageOf(q.error)}</Empty>;
  }
  return <div className="skeleton" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>;
}

/** A real <dialog>: the browser traps focus, closes on Escape and returns focus afterwards. */
export function Dialog({ title, sub, onClose, children, side, footer }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; side?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), down = useRef(false);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  const leave = useCallback(() => {
    const d = ref.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return onClose();
    d.classList.add('leaving'); setTimeout(onClose, 180);
  }, [onClose]);
  return (
    <dialog ref={ref} className={side ? 'side' : ''} aria-labelledby={id} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); leave(); }}
      onPointerDown={(e) => { down.current = e.target === ref.current; }} onClick={(e) => { if (down.current && e.target === ref.current) leave(); }}>
      <div className="sheet">
        <header><div><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div><IconButton icon={X} label="Close" onClick={leave} /></header>
        <div className="body">{children}</div>{footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

const Toast = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(Toast);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, set] = useState<{ text: string; n: number } | null>(null);
  const show = useCallback((text: string) => set((p) => ({ text, n: (p?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), 4000); return () => clearTimeout(x); }, [t]);
  // "manual" popovers sit above an open dialog.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const p = ref.current!; if (t) { p.hidePopover?.(); p.showPopover?.(); } else p.hidePopover?.(); }, [t]);
  return <Toast value={show}>{children}<div ref={ref} popover="manual" className="toast" role="status">{t && <span key={t.n}>{t.text}</span>}</div></Toast>;
}

/** Runs a save: busy while it runs, field errors where they belong, everything else in one message. */
export function useSave() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null);
  const lock = useRef(false);
  const run = async (work: () => Promise<unknown>) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(null);
    try { await work(); return true; }
    catch (e) { setError(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', messageOf(e))); if (!(e instanceof ApiError)) console.error(e); return false; }
    finally { lock.current = false; setBusy(false); }
  };
  const fields = error?.fields ?? {};
  return { busy, run, error, setError, field: (name: string) => fields[name], message: error && !Object.keys(fields).length ? error.message : null };
}
/** Words appear one after another. Screen readers get the whole sentence. */
export const Reveal = ({ text }: { text: string }) => <span className="reveal" key={text} aria-label={text} role="text">{text.split(' ').map((w, i) => <span aria-hidden key={i}><i style={{ animationDelay: `${i * 45}ms` }}>{w}</i> </span>)}</span>;
