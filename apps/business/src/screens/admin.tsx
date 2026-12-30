import { ArrowLeft, ClipboardText, MapPin, NavigationArrow, SignOut, Storefront, UserCircle } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router';
import { api, get } from '../api.ts';
import { useCategories, useMine } from '../business.tsx';
import { BUSINESS_STATUS, DAYS, WEEK, dayShort, duration, kes, phone, plural, time } from '../format.ts';
import { useSession } from '../session.tsx';
import type { AdminBusiness, AdminList, BusinessStatus, Decision, Location } from '../types.ts';
import { Button, Dialog, Empty, Load, Logo, Note, Problem, Tabs, TextArea, useSave, useToast } from '../ui.tsx';
import { Account } from './account.tsx';
import { LegalLinks } from './legal.tsx';

const LISTS: [BusinessStatus, string][] = [['submitted', 'Waiting'], ['info_requested', 'Needs information'], ['approved', 'Approved'], ['suspended', 'Suspended'], ['rejected', 'Not approved'], ['draft', 'Not sent yet'], ['closed', 'Closed']];
const State = ({ status }: { status: BusinessStatus }) => <span className={`chip ${BUSINESS_STATUS[status][0]}`}>{BUSINESS_STATUS[status][1]}</span>;
const when = (at: string) => `${dayShort(at)}, ${time(at)}`;

/** Pages for the WashOut team. The API checks the admin role on every call; this only decides what to draw. */
export function Admin() {
  const { signOut, me } = useSession(), out = useSave(), mine = useMine(), path = useLocation().pathname;
  const links = <><NavLink to="/admin" end={path === '/admin/account'}><ClipboardText size={24} weight="fill" aria-hidden /><span>Review businesses</span></NavLink><Link to={mine.data?.businesses.length ? '/' : '/start'}><Storefront size={24} aria-hidden /><span>Business portal</span></Link><NavLink to="/admin/account"><UserCircle size={24} aria-hidden /><span>Your account</span></NavLink></>;
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside><Link to="/admin" className="home"><Logo light suffix="Admin" /></Link><nav aria-label="Main">{links}</nav></aside>
      <main id="main" tabIndex={-1}>
        <div className="phone-top"><Logo suffix="Admin" /></div>
        <div className="content"><div className="enter" key={path}><Routes>
          <Route path="/admin" element={<List />} /><Route path="/admin/businesses/:id" element={<Review />} /><Route path="/admin/account" element={<Account />} /><Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes></div>
          <p className="signed">Signed in as {me?.fullName}. <button type="button" className="link" disabled={out.busy} onClick={() => out.run(signOut)}><SignOut size={16} aria-hidden /> Sign out</button></p><Problem>{out.error?.message}</Problem>
          <LegalLinks />
        </div>
      </main>
      <nav className="bottom" aria-label="Main">{links}</nav>
    </div>
  );
}

function List() {
  const [params, set] = useSearchParams(), asked = params.get('show'), status = LISTS.find(([s]) => s === asked)?.[0] ?? 'submitted';
  const q = useQuery({ queryKey: ['admin', 'list', status], placeholderData: keepPreviousData, refetchInterval: 30_000, queryFn: () => get<AdminList>(`/admin/businesses?status=${status}`) });
  return (
    <>
      <header className="page"><div><h1>Businesses</h1><p>Customers only see a business after you approve it</p></div></header>
      <div className="tools"><Tabs label="Status" value={status} onChange={(s) => set({ show: s }, { replace: true })} options={LISTS.map(([s, l]) => [s, q.data?.counts[s] ? `${l} ${q.data.counts[s]}` : l])} /></div>
      <Load q={q}>{({ items, counts }) => items.length ? <div className={q.isPlaceholderData ? 'stale' : ''}>
        <ul className="list people">{items.map((b) => <li key={b.id}><Link to={`/admin/businesses/${b.id}`}><span className="avatar" aria-hidden>{(b.name.match(/[\p{L}\d]/u)?.[0] ?? '#').toUpperCase()}</span>
          <span className="v"><b>{b.name}</b><small>{[b.area, b.contactName, phone(b.phone)].filter(Boolean).join(' · ')}</small></span><small>{b.submittedAt ? `Sent ${when(b.submittedAt)}` : `Started ${when(b.createdAt)}`}</small></Link></li>)}</ul>
        {(counts[status] ?? 0) > items.length && <p className="muted gap">Showing the first {items.length} of {counts[status]}.</p>}
      </div> : <Empty icon={ClipboardText} title={status === 'submitted' ? 'Nothing to review' : 'None here'}>{status === 'submitted' ? 'New businesses show up here when they send their details.' : 'Choose another list above.'}</Empty>}</Load>
    </>
  );
}

const DECISIONS: Record<Decision, { title: string; button: string; done: string; explain: string }> = {
  approved: { title: 'Approve this business?', button: 'Approve', done: 'Business approved', explain: 'Customers will be able to find and book it straight away.' },
  info_requested: { title: 'Ask for more information', button: 'Send request', done: 'Request sent', explain: 'They can change their details and send them again.' },
  rejected: { title: "Don't approve this business", button: "Don't approve", done: 'Business not approved', explain: 'They can change their details and send them again.' },
  suspended: { title: 'Suspend this business', button: 'Suspend', done: 'Business suspended', explain: 'Customers will no longer be able to find or book it.' },
};
const STEP = { location: 'a location', hours: 'opening hours', bays: 'a wash bay', photo: 'a photo', services: 'a service with a price' };
const EVENT: Record<string, string> = { created: 'Registered', submitted: 'Sent for review', approved: 'Approved', info_requested: 'Asked for more information', rejected: 'Not approved', suspended: 'Suspended', closed: 'Closed by its owner' };

function Review() {
  const id = useParams().id!, key = ['admin', 'business', id], q = useQuery({ queryKey: key, queryFn: () => get<AdminBusiness>(`/admin/businesses/${id}`) });
  const cache = useQueryClient(), save = useSave(), toast = useToast(), [choice, setChoice] = useState<Decision | null>(null), [note, setNote] = useState('');
  const open = (d: Decision) => { setNote(''); save.setError(null); setChoice(d); };
  const decide = (d: Decision) => save.run(async () => {
    const b = await api<AdminBusiness & { smsSent: boolean }>('POST', `/admin/businesses/${id}/review`, { decision: d, note: d === 'approved' ? null : note });
    cache.setQueryData(key, b); cache.invalidateQueries({ queryKey: ['admin', 'list'] }); setChoice(null);
    toast(b.smsSent ? DECISIONS[d].done : `${DECISIONS[d].done}, but the SMS didn't send. Call them on ${phone(b.phone)}.`);
  });
  return (
    <>
      <Link to={`/admin${q.data ? `?show=${q.data.status}` : ''}`} className="up"><ArrowLeft size={20} weight="bold" aria-hidden /> Businesses</Link>
      <Load q={q}>{(b) => <>
        <header className="page"><div><h1>{b.name}</h1><p>{b.submittedAt ? `Sent for review ${when(b.submittedAt)}` : 'Not sent for review yet'}</p></div><State status={b.status} /></header>
        {b.reviewNote && b.status !== 'approved' && <Note tone="warn"><b>What we told them</b><br />{b.reviewNote}</Note>}
        {b.missing.length > 0 && !['draft', 'closed'].includes(b.status) && <Note tone="warn"><b>Something is missing</b><br />This business no longer has {b.missing.map((m) => STEP[m]).join(', ')}.</Note>}
        <div className="two">
          <section className="card pad"><h2>Details</h2><dl className="facts">
            <dt>Contact</dt><dd>{b.contactName || 'Removed'}</dd><dt>Phone</dt><dd>{b.phone ? <a href={`tel:${b.phone}`}>{phone(b.phone)}</a> : 'Removed'}</dd>
            <dt>Email</dt><dd>{b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : 'Not given'}</dd><dt>Registration number</dt><dd>{b.registrationNumber ?? 'Not given'}</dd>
            {b.owner && <><dt>Account owner</dt><dd>{b.owner.name ?? 'No name'}{b.owner.phone && `, ${phone(b.owner.phone)}`}</dd></>}<dt>About</dt><dd>{b.description ?? 'Not given'}</dd></dl></section>
          <Services b={b} />
        </div>
        {b.locations.map((l) => <Place key={l.id} l={l} />)}
        <section className="card pad after"><h2>History</h2>{b.history.length ? <ul className="events">{b.history.map((h, i) => <li key={i}><div><b>{EVENT[h.action] ?? h.action}</b>{h.reason && <p>{h.reason}</p>}<small>{h.by ?? 'WashOut team'}</small></div><time dateTime={h.at}>{when(h.at)}</time></li>)}</ul> : <p>Nothing recorded yet.</p>}</section>
        {b.status === 'submitted' && <div className="decide"><Button disabled={b.missing.length > 0} onClick={() => open('approved')}>Approve</Button><Button kind="outline" onClick={() => open('info_requested')}>Ask for more information</Button><Button kind="text" className="red" onClick={() => open('rejected')}>Don't approve</Button></div>}
        {b.status === 'approved' && <div className="decide"><Button kind="outline" className="red" onClick={() => open('suspended')}>Suspend</Button></div>}
        {b.status === 'suspended' && <div className="decide"><Button onClick={() => open('approved')}>End suspension</Button></div>}
        {choice && <Dialog title={DECISIONS[choice].title} sub={b.name} onClose={() => setChoice(null)} footer={<><Problem>{save.message}</Problem>
          <Button wide kind={choice === 'suspended' || choice === 'rejected' ? 'danger' : 'primary'} busy={save.busy} disabled={choice !== 'approved' && note.trim().length < 3} onClick={() => decide(choice)}>{DECISIONS[choice].button}</Button></>}>
          <p>{DECISIONS[choice].explain}</p>
          {choice !== 'approved' && <TextArea label={choice === 'info_requested' ? 'What do they need to change?' : 'Why?'} hint="They will read this exactly as you write it." value={note} onText={setNote} max={300} error={save.field('note')} />}
          <p className="muted">We'll send an SMS to {phone(b.phone)}.</p></Dialog>}
      </>}</Load>
    </>
  );
}

function Services({ b }: { b: AdminBusiness }) {
  const cats = useCategories(), name = (id: string) => cats.data?.find((c) => c.id === id)?.name ?? 'Vehicle', many = b.locations.length > 1;
  return (
    <section className="card pad"><h2>Services and prices</h2>{b.services.length ? <ul className="events">{b.services.map((s) => <li key={s.id}><div><b>{s.name}</b>{!s.active && ' (off)'}<p>{s.inclusions}</p>
      <small>{s.prices.map((p) => `${name(p.categoryId)}${many ? ` at ${b.locations.find((l) => l.id === p.locationId)?.name}` : ''} ${kes(p.priceKes)}`).join(' · ') || 'No prices'}</small></div><span className="nowrap">{duration(s.durationMinutes)}</span></li>)}</ul> : <p>None added yet.</p>}</section>
  );
}

function Place({ l }: { l: Location }) {
  return (
    <section className="card pad after"><h2>{l.name}{!l.active && ' (paused)'}</h2>
      <div className="two flat">
        {l.photoUrl ? <a href={l.photoUrl} target="_blank" rel="noreferrer" className="shot"><img src={l.photoUrl} alt={`Photo of ${l.name}`} /></a> : <span className="noimg shot"><MapPin size={32} weight="fill" aria-hidden /></span>}
        <div><dl className="facts"><dt>Address</dt><dd>{l.address}, {l.area}</dd><dt>Bays</dt><dd>{plural(l.bays.filter((x) => x.active).length, 'open bay')}</dd>
          {WEEK.map((d) => { const h = l.hours.find((x) => x.weekday === d); return <Hours key={d} day={DAYS[d]!} text={h ? `${h.opens} to ${h.closes}` : 'Closed'} />; })}</dl>
          <a className="map" href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`} target="_blank" rel="noreferrer"><NavigationArrow size={20} weight="fill" aria-hidden /> Check on the map</a></div>
      </div>
    </section>
  );
}
const Hours = ({ day, text }: { day: string; text: string }) => <><dt>{day}</dt><dd>{text}</dd></>;
