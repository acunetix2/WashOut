import { ArrowLeft, UsersThree } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, get } from '../../api.ts';
import { ROLES, dayShort, kes, phone, plural } from '../../format.ts';
import type { AdminCustomer, AdminCustomerRow, Paged } from '../../types.ts';
import { Button, Chip, Dialog, Empty, Load, Problem, Tabs, TextArea, useSave, useToast } from '../../ui.tsx';
import { Notes, Pager, Search, initial, useCan, useFilters, when } from './parts.tsx';

type Show = 'all' | 'active' | 'suspended';
export function Customers() {
  const f = useFilters(), show = (['active', 'suspended'].includes(f.value('show')) ? f.value('show') : 'all') as Show, find = f.value('q');
  const q = useQuery({ queryKey: ['admin', 'customers', show, find, f.page], placeholderData: keepPreviousData, queryFn: () => get<Paged<AdminCustomerRow>>(`/admin/customers?${new URLSearchParams({ q: find, page: String(f.page), ...(show !== 'all' && { status: show }) })}`) });
  return (
    <>
      <header className="page"><div><h1>Customers</h1><p>{q.data ? plural(q.data.total, find || show !== 'all' ? 'match' : 'customer', find || show !== 'all' ? 'matches' : undefined) : 'People who book washes'}</p></div></header>
      <div className="tools"><Tabs label="Status" value={show} onChange={(s) => f.change({ show: s === 'all' ? null : s })} options={[['all', 'All'], ['active', 'Active'], ['suspended', 'Suspended']]} /><Search label="Name, phone or plate" value={find} onText={(v) => f.change({ q: v })} /></div>
      <Load q={q}>{(d) => d.items.length ? <div className={q.isPlaceholderData ? 'stale' : ''}><ul className="list people">{d.items.map((c) => <li key={c.id}><Link to={`/admin/customers/${c.id}`}><span className="avatar" aria-hidden>{initial(c.name)}</span>
        <span className="v"><b>{c.name ?? 'No name yet'}</b><small>{[c.phone && phone(c.phone), c.email].filter(Boolean).join(' · ')}</small></span>{c.status === 'suspended' && <span className="chip bad">Suspended</span>}<small>{plural(c.bookings, 'booking')} · joined {dayShort(c.createdAt)}</small></Link></li>)}</ul>
        <Pager of={d} onPage={(p) => f.change({ page: String(p) })} /></div> : <Empty icon={UsersThree} title={find ? 'Nobody matches' : 'None here'}>{find ? 'Try part of a name, a phone number or a number plate.' : 'Customers show up here after they sign up.'}</Empty>}</Load>
    </>
  );
}

const EVENT: Record<string, string> = { 'user.suspended': 'Suspended', 'user.restored': 'Restored', 'user.role_changed': 'WashOut role changed', 'user.admin_added': 'Made a WashOut admin', 'user.admin_removed': 'Removed as a WashOut admin' };
export function Customer() {
  const id = useParams().id!, key = ['admin', 'customer', id], q = useQuery({ queryKey: key, queryFn: () => get<AdminCustomer>(`/admin/customers/${id}`) }), can = useCan();
  const cache = useQueryClient(), save = useSave(), toast = useToast(), [open, setOpen] = useState(false), [reason, setReason] = useState('');
  const change = (status: 'active' | 'suspended') => save.run(async () => {
    cache.setQueryData(key, await api<AdminCustomer>('POST', `/admin/customers/${id}/status`, { status, reason })); cache.invalidateQueries({ queryKey: ['admin', 'customers'] });
    setOpen(false); toast(status === 'suspended' ? 'Customer suspended' : 'Customer restored');
  });
  return (
    <>
      <Link to="/admin/customers" className="up"><ArrowLeft size={20} weight="bold" aria-hidden /> Customers</Link>
      <Load q={q}>{(c) => { const off = c.status === 'suspended'; return <>
        <header className="page"><div><h1>{c.name ?? 'No name yet'}</h1><p>Joined {dayShort(c.createdAt)}</p></div><span className={`chip ${off ? 'bad' : 'good'}`}>{off ? 'Suspended' : 'Active'}</span></header>
        <div className="tiles four">{([['Bookings', c.totals.bookings], ['Upcoming', c.totals.upcoming], ['Finished', c.totals.finished], ['Cancelled', c.totals.cancelled]] as const).map(([l, v]) => <div key={l} className="card tile"><p>{l}</p><strong>{v}</strong></div>)}</div>
        <div className="two">
          <section className="card pad"><h2>Details</h2><dl className="facts"><dt>Phone</dt><dd>{c.phone ? <a href={`tel:${c.phone}`}>{phone(c.phone)}</a> : 'Not given'}</dd><dt>Email</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : 'Not given'}</dd>
            {c.businesses.length > 0 && <><dt>Works at</dt><dd>{c.businesses.map((b) => <div key={b.id}><Link to={`/admin/businesses/${b.id}`}>{b.name}</Link>, {ROLES[b.role][0].toLowerCase()}</div>)}</dd></>}</dl></section>
          <section className="card pad"><h2>Vehicles</h2>{c.vehicles.length ? <ul className="events">{c.vehicles.map((v) => <li key={v.id}><div><b>{v.registration}</b><p>{v.make} {v.model}</p></div><small>{v.removed ? 'Removed' : v.categoryName}</small></li>)}</ul> : <p>None added yet.</p>}</section>
        </div>
        <section className="card pad after"><h2>Latest bookings</h2>{c.recent.length ? <ul className="events">{c.recent.map((b) => <li key={b.id}><div><Link to={`/admin/bookings?id=${b.id}&q=${b.reference}`}>{b.businessName}</Link><p>{when(b.startsAt)} · {b.registration}</p><small>{b.reference} · {kes(b.totalKes)}</small></div><Chip status={b.status} /></li>)}</ul> : <p>None yet.</p>}</section>
        <Notes path={`/admin/customers/${id}`} />
        {c.history.length > 0 && <section className="card pad after"><h2>History</h2><ul className="events">{c.history.map((h, i) => <li key={i}><div><b>{EVENT[h.action] ?? h.action}</b>{h.reason && <p>{h.reason}</p>}<small>{h.by ?? 'WashOut team'}</small></div><time dateTime={h.at}>{when(h.at)}</time></li>)}</ul></section>}
        {can('suspend') && !c.platformRole && <div className="decide"><Button kind="outline" className={off ? '' : 'red'} onClick={() => { setReason(''); save.setError(null); setOpen(true); }}>{off ? 'Restore account' : 'Suspend'}</Button></div>}
        {open && <Dialog title={off ? 'Restore this account?' : 'Suspend this customer?'} sub={c.name ?? (c.phone && phone(c.phone))} onClose={() => setOpen(false)} footer={<><Problem>{save.message}</Problem><Button wide kind={off ? 'primary' : 'danger'} busy={save.busy} disabled={reason.trim().length < 3} onClick={() => change(off ? 'active' : 'suspended')}>{off ? 'Restore' : 'Suspend'}</Button></>}>
          <p>{off ? 'They will be able to sign in and book again.' : "They'll be signed out everywhere and can't sign in. Their upcoming bookings stay, so cancel those separately if you need to."}</p>
          <TextArea label="Why?" hint="Only the WashOut team can read this." value={reason} onText={setReason} max={300} error={save.field('reason')} /></Dialog>}
      </>; }}</Load>
    </>
  );
}
