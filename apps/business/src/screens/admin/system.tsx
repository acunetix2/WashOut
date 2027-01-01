import { CheckCircle, ClockCounterClockwise, Plus, Question, WarningCircle, XCircle, type Icon } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, get } from '../../api.ts';
import { dayShort, phone, plural } from '../../format.ts';
import { useSession } from '../../session.tsx';
import type { AdminAudit, AdminControls, AdminMember, AdminStatus, Paged, PlatformRole, Settings } from '../../types.ts';
import { Button, Choices, Dialog, Empty, Field, Load, Problem, Select, Switch, Tabs, TextArea, useSave, useToast } from '../../ui.tsx';
import { Pager, initial, useCan, useFilters, when } from './parts.tsx';

// Controls
type Flag = 'bookingsOpen' | 'registrationsOpen' | 'paymentsOpen' | 'maintenance';
/** Turning one of these off (or maintenance on) stops people using WashOut, so it asks first. */
const FLAGS: { key: Flag; label: string; note: string; safe: boolean; title: string; button: string; effect: string; ask: string }[] = [
  { key: 'bookingsOpen', label: 'Customers can book', note: 'Car washes can still add walk-ins when this is off.', safe: true, title: 'Pause new bookings?', button: 'Pause bookings', effect: 'Nobody can book in the app until you turn this on again. Existing bookings are not changed.', ask: 'bookings' },
  { key: 'registrationsOpen', label: 'New businesses can register', note: 'Businesses already on WashOut are not affected.', safe: true, title: 'Pause new registrations?', button: 'Pause registrations', effect: 'New car washes will be asked to try again later.', ask: 'registrations' },
  { key: 'paymentsOpen', label: 'Customers can pay in the app', note: 'Shows the wallet in the customer app.', safe: true, title: 'Close payments in the app?', button: 'Close payments', effect: 'Customers will pay at the car wash. Refunds already started still go through.', ask: 'payments' },
  { key: 'maintenance', label: 'Maintenance mode', note: 'Closes the customer app and the business portal. Only these admin pages keep working.', safe: false, title: 'Turn on maintenance mode?', button: 'Turn on', effect: 'Customers and car washes will only see your message. Car washes will not be able to update washes or add walk-ins.', ask: 'maintenance' },
];
const PAY_NOTE: Record<AdminControls['payments'], string> = { off: 'Paystack is not connected yet.', test: 'Paystack is in test mode. Customers see the wallet, but no money moves.', live: 'Paystack is live. Customers pay real money.' };
export function Controls() {
  const key = ['admin', 'controls'], q = useQuery({ queryKey: key, queryFn: () => get<AdminControls>('/admin/controls') }), cache = useQueryClient(), save = useSave(), toast = useToast();
  const [ask, setAsk] = useState<(typeof FLAGS)[number] | null>(null), [type, setType] = useState<{ id: string | null; name: string; active: boolean } | null>(null);
  const send = (work: () => Promise<AdminControls>, said: string, done?: () => void) => save.run(async () => { cache.setQueryData(key, await work()); cache.invalidateQueries({ queryKey: ['categories'] }); done?.(); toast(said); });
  const put = (body: Partial<Settings>, said: string, done?: () => void) => send(() => api('PUT', '/admin/controls', body), said, done);
  return (
    <>
      <header className="page"><div><h1>Controls</h1><p>Changes reach the apps within 15 seconds and are kept in the audit log</p></div></header>
      <Load q={q}>{(d) => <div className="account">
        {!ask && !type && <Problem>{save.message}</Problem>}
        <section className="card pad"><h2>What is open</h2><div className="flags">{FLAGS.map((f) => <div key={f.key}><Switch label={<><b>{f.label}</b><small>{f.key === 'paymentsOpen' ? PAY_NOTE[d.payments] : f.note}</small></>} on={d.settings[f.key]} disabled={save.busy || (f.key === 'paymentsOpen' && d.payments === 'off' && !d.settings.paymentsOpen)} onChange={(on) => { save.setError(null); if (on === f.safe) put({ [f.key]: on }, on ? `${f.label}: on` : `${f.label}: off`); else setAsk(f); }} /></div>)}</div></section>
        <Rules key={JSON.stringify(d.settings)} d={d} />
        <Charges key={`${d.settings.commissionPercent} ${d.settings.growthPlanKes} ${d.settings.growthPercent} ${d.settings.proPlanKes}`} d={d} />
        <section className="card pad"><h2>Vehicle types</h2><p>Car washes set a price for each type. A hidden type can't be chosen for new vehicles.</p>
          <ul className="events">{d.vehicleTypes.map((t) => <li key={t.id} className="mid"><div><b>{t.name}</b><small className="block">{plural(t.vehicles, 'vehicle')}{!t.active && ' · hidden'}</small></div><Button kind="text" aria-label={`Edit ${t.name}`} onClick={() => { save.setError(null); setType(t); }}>Edit</Button></li>)}</ul>
          <div className="row"><Button kind="outline" icon={Plus} onClick={() => { save.setError(null); setType({ id: null, name: '', active: true }); }}>Add vehicle type</Button></div></section>
        {ask && <Dialog title={ask.title} onClose={() => setAsk(null)} footer={<><Problem>{save.message}</Problem><Button wide kind="danger" busy={save.busy} onClick={() => put({ [ask.key]: !ask.safe }, `${ask.label}: ${ask.safe ? 'off' : 'on'}`, () => setAsk(null))}>{ask.button}</Button></>}><p>{ask.effect}</p>
          {ask.key === 'maintenance' && <p>They will read: <b>{d.settings.maintenanceMessage || 'WashOut is being updated. Please try again soon.'}</b></p>}</Dialog>}
        {type && <Dialog title={type.id ? 'Edit vehicle type' : 'Add vehicle type'} onClose={() => setType(null)} footer={<><Problem>{save.message}</Problem><Button wide busy={save.busy} disabled={type.name.trim().length < 2} onClick={() => send(() => api(type.id ? 'PUT' : 'POST', `/admin/vehicle-types${type.id ? `/${type.id}` : ''}`, { name: type.name, active: type.active }), 'Vehicle type saved', () => setType(null))}>Save</Button></>}>
          <Field label="Name" value={type.name} onText={(name) => setType({ ...type, name })} maxLength={40} error={save.field('name')} autoFocus /><Switch label="Customers and car washes can choose it" on={type.active} onChange={(active) => setType({ ...type, active })} /></Dialog>}
      </div>}</Load>
    </>
  );
}
function Charges({ d }: { d: AdminControls }) {
  const s = d.settings, [v, set] = useState({ starter: String(s.commissionPercent), growth: s.growthPlanKes?.toString() ?? '', growthPercent: String(s.growthPercent), pro: s.proPlanKes?.toString() ?? '' }), cache = useQueryClient(), save = useSave(), toast = useToast();
  const number = (x: string) => (x === '' ? null : Number(x)), percent = (x: string) => x.replace(/[^\d.]/g, '').slice(0, 4), whole = (x: string) => x.replace(/\D/g, '').slice(0, 6);
  return (
    <form className="card pad stack" noValidate onSubmit={(e) => { e.preventDefault(); save.run(async () => { cache.setQueryData(['admin', 'controls'], await api('PUT', '/admin/controls', { commissionPercent: number(v.starter), growthPlanKes: number(v.growth), growthPercent: number(v.growthPercent), proPlanKes: number(v.pro) })); toast('Plans saved'); }); }}><h2>Plans for car washes</h2>
      <Field label="Starter commission" unit="%" inputMode="decimal" hint="Free to join. Taken from washes paid in the app, never from walk-ins or washes paid at the car wash." value={v.starter} onText={(x) => set({ ...v, starter: percent(x) })} error={save.field('commissionPercent')} />
      <div className="grid2"><Field label="Growth price a month" unit="KES" inputMode="numeric" hint="Leave empty to stop selling it" value={v.growth} onText={(x) => set({ ...v, growth: whole(x) })} error={save.field('growthPlanKes')} />
        <Field label="Growth commission" unit="%" inputMode="decimal" value={v.growthPercent} onText={(x) => set({ ...v, growthPercent: percent(x) })} error={save.field('growthPercent')} /></div>
      <Field label="Pro price a month" unit="KES" inputMode="numeric" hint="No commission. Leave empty to stop selling it." value={v.pro} onText={(x) => set({ ...v, pro: whole(x) })} error={save.field('proPlanKes')} />
      <p className="hint">New prices apply to new payments. Months already paid keep what was bought.</p>
      <Problem>{save.message}</Problem><div><Button type="submit" kind="outline" busy={save.busy}>Save plans</Button></div>
    </form>
  );
}
function Rules({ d }: { d: AdminControls }) {
  const s = d.settings, [v, set] = useState({ max: s.maxOpenBookings?.toString() ?? '', phone: s.supportPhone ? phone(s.supportPhone) : '', message: s.maintenanceMessage }), cache = useQueryClient(), save = useSave(), toast = useToast();
  const go = () => save.run(async () => {
    const digits = v.phone.replace(/[^\d+]/g, '').replace(/^0(?=\d{9}$)/, '+254');
    cache.setQueryData(['admin', 'controls'], await api('PUT', '/admin/controls', { maxOpenBookings: v.max ? Number(v.max) : null, supportPhone: digits || null, maintenanceMessage: v.message })); toast('Saved');
  });
  return (
    <form className="card pad stack" noValidate onSubmit={(e) => { e.preventDefault(); go(); }}><h2>Limits and contact</h2>
      <Field label="Upcoming bookings each customer can have" hint="Leave empty for no limit." inputMode="numeric" value={v.max} onText={(max) => set({ ...v, max: max.replace(/\D/g, '').slice(0, 3) })} error={save.field('maxOpenBookings')} />
      <Field label="Support phone" type="tel" hint={d.defaultSupportPhone ? `Leave empty to use ${phone(d.defaultSupportPhone)}.` : 'Shown to customers and in emails. Leave empty to show none.'} value={v.phone} onText={(p) => set({ ...v, phone: p })} error={save.field('supportPhone')} />
      <TextArea label="Maintenance message" hint="People read this while maintenance mode is on." value={v.message} onText={(message) => set({ ...v, message })} max={160} error={save.field('maintenanceMessage')} />
      <Problem>{save.message}</Problem><div><Button type="submit" busy={save.busy}>Save</Button></div>
    </form>
  );
}

// System status
type Point = AdminStatus['history'][number];
const SERVICE: Record<string, [name: string, about: string, call: string]> = { api: ['API', 'Answers the apps and this portal', 'request'], database: ['Database', 'Keeps accounts and bookings', 'check'], sms: ['SMS', 'Sign-in codes and booking messages', 'message'], email: ['Email', 'Codes and account emails', 'email'], photos: ['Photos', 'Car wash photos', 'upload'], payments: ['Payments', 'M-Pesa and card payments', 'request'] };
const STATE: Record<AdminStatus['services'][number]['state'], [string, string, Icon]> = { ok: ['good', 'Working', CheckCircle], problem: ['bad', 'Problem', WarningCircle], unknown: ['plain', 'Not used yet', Question], off: ['plain', 'Off', XCircle] };
const tone = (p: Point) => { const all = p.ok + p.failed; return !all ? 'idle' : !p.failed ? 'ok' : p.failed / all < 0.1 ? 'some' : 'many'; };
/** One bar per hour or day. Point at a bar, or use the arrow keys, to read it. */
function Strip({ points, hourly, call, name }: { points: Point[]; hourly: boolean; call: string; name: string }) {
  const [on, setOn] = useState<number | null>(null), p = on === null ? null : points[on]!, all = p ? p.ok + p.failed : 0;
  const text = p && `${hourly ? when(p.at) : dayShort(p.at)}: ${all ? `${plural(all, call)}, ${p.failed ? `${p.failed} failed` : 'all worked'}${p.ms === null ? '' : `, ${p.ms} ms on average`}` : 'not used'}`;
  const move = (n: number) => setOn((v) => Math.min(points.length - 1, Math.max(0, (v ?? points.length) + n)));
  return (
    <div className="strip">
      <div className="ticks" role="group" tabIndex={0} aria-label={`${name}, ${hourly ? 'last 24 hours' : 'last 90 days'}. Use the arrow keys to read each bar.`} onPointerLeave={() => setOn(null)} onBlur={() => setOn(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOn(Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)))); }}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); else return; e.preventDefault(); }}>
        {points.map((x, i) => <i key={x.at} className={`${tone(x)}${i === on ? ' on' : ''}`} aria-hidden />)}
      </div>
      <p className="read" aria-live="polite">{text ?? <><span>{hourly ? '24 hours ago' : '90 days ago'}</span><span>{hourly ? 'Now' : 'Today'}</span></>}</p>
    </div>
  );
}
export function Status() {
  const [range, setRange] = useState<AdminStatus['range']>('quarter');
  const q = useQuery({ queryKey: ['admin', 'status', range], refetchInterval: 60_000, placeholderData: keepPreviousData, queryFn: () => get<AdminStatus>(`/admin/status?range=${range}`) });
  return (
    <>
      <header className="page"><div><h1>System status</h1><p>{q.data ? `Checked ${when(q.data.checkedAt)}` : 'Checking'}</p></div><Tabs label="Period" value={range} onChange={setRange} options={[['quarter', '90 days'], ['day', '24 hours']]} /></header>
      <Load q={q} rows={6}>{(d) => { const down = d.services.filter((s) => s.state === 'problem').map((s) => SERVICE[s.id]?.[0] ?? s.id); return <>
        <div className={`all ${down.length ? 'bad' : 'good'}`} role="status">{down.length ? <WarningCircle size={22} weight="fill" aria-hidden /> : <CheckCircle size={22} weight="fill" aria-hidden />}<div><b>{down.length ? `Problem with ${down.join(' and ')}` : 'Everything is working'}</b><p>{down.length ? 'See the details below.' : 'No service is failing right now.'}</p></div></div>
        <section className={`card services${q.isPlaceholderData ? ' stale' : ''}`}><ul>{d.services.map((s) => {
          const [name, about, call] = SERVICE[s.id] ?? [s.id, '', 'call'], [color, label, I] = STATE[s.state], points = d.history.filter((p) => p.service === s.id), ok = points.reduce((n, p) => n + p.ok, 0), all = ok + points.reduce((n, p) => n + p.failed, 0);
          return <li key={s.id}><div className="line"><h2><I size={18} weight="fill" className={color} aria-hidden />{name}<span className="hide">{label}</span></h2><span className="share">{all ? `${ok === all ? 100 : (Math.floor((ok * 1000) / all) / 10).toFixed(1)}% worked` : s.state === 'off' ? 'Off' : 'Not used yet'}</span></div>
            {points.length > 0 && <Strip points={points} hourly={d.range === 'day'} call={call} name={name} />}
            <small>{[about, s.detail, s.id === 'database' && `${d.databaseMb} MB used`].filter(Boolean).join(' · ')}</small>
            {s.lastErrorAt && <small className={s.state === 'problem' ? 'error' : ''}>Last failed {when(s.lastErrorAt)}{s.lastError && `: ${s.lastError}`}</small>}</li>; })}</ul>
          <p className="key"><span><i className="ok" />All worked</span><span><i className="some" />Some failed</span><span><i className="many" />10% or more failed</span><span><i className="idle" />Not used</span></p></section>
        <section className="card pad after"><h2>Recent errors</h2>{d.errors.length ? <ul className="events">{d.errors.map((e) => <li key={e.id}><div><b>{SERVICE[e.service]?.[0] ?? e.service}</b><p>{e.message}</p></div><time dateTime={e.at}>{when(e.at)}</time></li>)}</ul> : <p>None recorded.</p>}</section>
      </>; }}</Load>
    </>
  );
}

// WashOut team
const ROLE: Record<PlatformRole, [string, string]> = { admin: ['Admin', 'Can do everything, including approvals, controls and this team'], finance: ['Finance', 'Sees businesses, bookings and the audit log'], support: ['Support', 'Helps customers, cancels bookings and suspends accounts'] };
export function Team() {
  const key = ['admin', 'team'], q = useQuery({ queryKey: key, queryFn: () => get<{ items: AdminMember[] }>('/admin/team') }), { me } = useSession(), cache = useQueryClient(), save = useSave(), toast = useToast();
  const [edit, setEdit] = useState<{ member: AdminMember | null; phone: string; role: PlatformRole; remove: boolean } | null>(null);
  const send = (role: PlatformRole | null, said: string) => save.run(async () => { cache.setQueryData(key, await api('PUT', '/admin/team', { phone: edit!.phone, role })); setEdit(null); toast(said); });
  const open = (member: AdminMember | null) => { save.setError(null); setEdit({ member, phone: member?.phone ?? '', role: member?.role ?? 'support', remove: false }); };
  return (
    <>
      <header className="page"><div><h1>WashOut team</h1><p>People who can open these admin pages</p></div><Button icon={Plus} onClick={() => open(null)}>Add person</Button></header>
      <Load q={q}>{({ items }) => <ul className="list people">{items.map((p) => <li key={p.id}><div><span className="avatar" aria-hidden>{initial(p.name)}</span><span className="v"><b>{p.name ?? 'No name yet'}</b><small>{p.phone && phone(p.phone)}</small></span><span className="chip plain">{ROLE[p.role][0]}</span>
        {p.id === me?.id ? <small>You</small> : <Button kind="text" aria-label={`Change ${p.name ?? 'person'}`} onClick={() => open(p)}>Change</Button>}</div></li>)}</ul>}</Load>
      {edit && (edit.remove ? <Dialog key="remove" title="Remove from the team?" sub={edit.member?.name} onClose={() => setEdit(null)} footer={<><Problem>{save.message}</Problem><div className="pair"><Button kind="outline" onClick={() => setEdit({ ...edit, remove: false })}>Back</Button><Button kind="danger" busy={save.busy} onClick={() => send(null, 'Removed from the team')}>Remove</Button></div></>}><p>They lose access to these pages straight away. Their own WashOut account stays.</p></Dialog>
        : <Dialog key="edit" title={edit.member ? 'Change role' : 'Add person'} sub={edit.member?.name} onClose={() => setEdit(null)} footer={<><Problem>{save.message}</Problem><Button wide busy={save.busy} disabled={!edit.phone.trim() || edit.role === edit.member?.role} onClick={() => send(edit.role, edit.member ? 'Role changed' : 'Added to the team')}>{edit.member ? 'Save role' : 'Add'}</Button>{edit.member && <Button wide kind="text" className="red" onClick={() => setEdit({ ...edit, remove: true })}>Remove from the team</Button>}</>}>
          {!edit.member && <Field label="Their phone number" type="tel" hint="They need a WashOut account first." value={edit.phone} onText={(p) => setEdit({ ...edit, phone: p })} error={save.field('phone')} autoFocus />}
          <Choices legend="Role" value={edit.role} onChange={(role) => setEdit({ ...edit, role })} options={(Object.keys(ROLE) as PlatformRole[]).map((r) => ({ value: r, label: ROLE[r][0], note: ROLE[r][1] }))} /></Dialog>)}
    </>
  );
}

// Audit log
const ACTION: Record<string, string> = {
  'booking.cancelled': 'Cancelled a booking', 'business.created': 'Registered a business', 'business.submitted': 'Sent a business for review', 'business.approved': 'Approved a business', 'business.info_requested': 'Asked a business for more information', 'business.rejected': 'Did not approve a business', 'business.suspended': 'Suspended a business', 'business.closed': 'Closed a business', 'business.payout_changed': 'Changed payout details', 'business.loyalty_changed': 'Changed the loyalty card', 'review.hidden': 'Hid a review', 'review.restored': 'Showed a review again',
  'controls.changed': 'Changed controls', 'staff.invited': 'Invited a worker', 'staff.joined': 'Joined a car wash', 'staff.removed': 'Removed a worker', 'staff.role_changed': "Changed a worker's role", 'user.deleted': 'Deleted an account', 'user.suspended': 'Suspended a customer', 'user.restored': 'Restored a customer', 'user.role_changed': 'Changed a WashOut role', 'user.admin_added': 'Made someone an admin', 'user.admin_removed': 'Removed an admin',
  'vehicle_type.added': 'Added a vehicle type', 'vehicle_type.changed': 'Changed a vehicle type',
};
const SETTING: Record<string, string> = { bookingsOpen: 'Customers can book', registrationsOpen: 'New businesses can register', paymentsOpen: 'Customers can pay in the app', commissionPercent: 'Starter commission (%)', monthlyPlanKes: 'Monthly plan price (KES)', growthPlanKes: 'Growth price (KES)', growthPercent: 'Growth commission (%)', proPlanKes: 'Pro price (KES)', maintenance: 'Maintenance mode', maintenanceMessage: 'Maintenance message', maxOpenBookings: 'Upcoming bookings per customer', supportPhone: 'Support phone' };
const say = (v: unknown) => (v === true ? 'on' : v === false ? 'off' : v === null || v === '' || v === undefined ? 'none' : String(v));
function changes(a: AdminAudit): string[] {
  const d = a.details as Record<string, any> | null;
  if (!d) return [];
  if (a.action === 'controls.changed') return Object.entries(d).map(([k, v]) => `${SETTING[k] ?? k}: ${say(v?.from)} to ${say(v?.to)}`);
  if (a.action === 'business.payout_changed') return [`Now ${d.to}, ending ${d.ending}`];
  if (a.action === 'business.loyalty_changed') return [d.off ? 'Turned off' : `Free after ${d.every} washes, up to KES ${d.maxKes}`];
  if (a.action === 'user.role_changed') return [`${ROLE[d.from as PlatformRole]?.[0] ?? 'No role'} to ${ROLE[d.to as PlatformRole]?.[0] ?? 'no role'}`];
  if (a.action === 'vehicle_type.changed' && d.from && d.to) return [d.from.name !== d.to.name && `${d.from.name} to ${d.to.name}`, d.from.active !== d.to.active && (d.to.active ? 'Shown again' : 'Hidden')].filter((x) => !!x) as string[];
  return [];
}
const TYPES: [string, string][] = [['', 'Everything'], ['business', 'Businesses'], ['user', 'People'], ['booking', 'Bookings'], ['settings', 'Controls'], ['vehicle_type', 'Vehicle types'], ['staff', 'Car wash workers']];
export function Audit() {
  const f = useFilters(), type = TYPES.some(([t]) => t === f.value('type')) ? f.value('type') : '', can = useCan();
  const q = useQuery({ queryKey: ['admin', 'audit', type, f.page], placeholderData: keepPreviousData, queryFn: () => get<Paged<AdminAudit>>(`/admin/audit?${new URLSearchParams({ page: String(f.page), ...(type && { type }) })}`) });
  const target = (a: AdminAudit): ReactNode => {
    const to = a.targetType === 'business' ? `/admin/businesses/${a.targetId}` : a.targetType === 'booking' ? `/admin/bookings?id=${a.targetId}` : a.targetType === 'user' && a.action !== 'user.deleted' && can('customers') ? `/admin/customers/${a.targetId}` : null;
    return a.target ? to ? <Link to={to}>{a.target}</Link> : a.target : null;
  };
  return (
    <>
      <header className="page"><div><h1>Audit log</h1><p>Who changed what. Nobody can edit it here</p></div></header>
      <div className="tools"><Select label="Show" value={type} onText={(t) => f.change({ type: t })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
      <Load q={q}>{(d) => d.items.length ? <div className={q.isPlaceholderData ? 'stale' : ''}><section className="card pad"><ul className="events log">{d.items.map((a) => <li key={a.id}><div><b>{ACTION[a.action] ?? a.action}</b>{a.target && <p>{target(a)}</p>}{changes(a).map((c) => <p key={c}>{c}</p>)}{a.reason && <p>Reason: {a.reason}</p>}<small>{a.by ?? (a.system ? 'Run from the server' : 'No name yet')}</small></div><time dateTime={a.at}>{when(a.at)}</time></li>)}</ul></section>
        <Pager of={d} onPage={(p) => f.change({ page: String(p) })} /></div> : <Empty icon={ClockCounterClockwise} title="Nothing recorded">Changes show up here as they happen.</Empty>}</Load>
    </>
  );
}
