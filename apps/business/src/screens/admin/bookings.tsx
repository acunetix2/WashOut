import { CalendarBlank, CalendarCheck, Check, Garage, MapPin, User } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, get } from '../../api.ts';
import { STATUS, dayLong, dayShort, kes, phone, plural, time } from '../../format.ts';
import type { AdminBooking, AdminBookingRow, Paged } from '../../types.ts';
import { Button, Chip, Dialog, Empty, Load, Problem, Tabs, TextArea, useSave, useToast } from '../../ui.tsx';
import { Pager, Search, useCan, useFilters, when } from './parts.tsx';

const SHOW = [['all', 'All'], ['upcoming', 'Upcoming'], ['active', 'At the car wash'], ['finished', 'Finished'], ['cancelled', 'Cancelled'], ['late', 'Never started']] as [string, string][];
export function Bookings() {
  const f = useFilters(), show = SHOW.some(([s]) => s === f.value('show')) ? f.value('show') : 'all', find = f.value('q'), date = /^\d{4}-\d\d-\d\d$/.test(f.value('date')) ? f.value('date') : '', id = f.value('id'), filtered = !!find || !!date || show !== 'all';
  const q = useQuery({ queryKey: ['admin', 'bookings', show, find, date, f.page], placeholderData: keepPreviousData, refetchInterval: 30_000, queryFn: () => get<Paged<AdminBookingRow>>(`/admin/bookings?${new URLSearchParams({ show, q: find, page: String(f.page), ...(date && { date }) })}`) });
  return (
    <>
      <header className="page"><div><h1>Bookings</h1><p>{q.data ? plural(q.data.total, filtered ? 'match' : 'booking', filtered ? 'matches' : undefined) : 'Every booking and walk-in'}</p></div></header>
      <div className="tools"><Tabs label="Status" value={show} onChange={(s) => f.change({ show: s === 'all' ? null : s })} options={SHOW} /></div>
      <div className="tools filters"><Search label="Reference, plate, person or business" value={find} onText={(v) => f.change({ q: v })} /><label className="search"><span>Day</span><input type="date" value={date} onChange={(e) => f.change({ date: e.target.value })} /></label>{date && <Button kind="text" onClick={() => f.change({ date: null })}>Any day</Button>}</div>
      <Load q={q}>{(d) => d.items.length ? <div className={q.isPlaceholderData ? 'stale' : ''}><ul className="list wide-t">{d.items.map((b) => <li key={b.id}><button type="button" onClick={() => f.change({ id: b.id }, true)}>
        <span className="t"><b>{time(b.startsAt)}</b><small>{dayShort(b.startsAt)}</small></span><span className="v"><b className="plate">{b.registration}</b><small>{b.reference}</small></span>
        <span className="s">{b.businessName}<small>{[b.customerName ?? 'No name given', b.source === 'walk_in' && 'Walk-in', b.area].filter(Boolean).join(' · ')}</small></span><Chip status={b.status} /><b className="k">{kes(b.totalKes)}</b></button></li>)}</ul>
        <Pager of={d} onPage={(p) => f.change({ page: String(p) })} /></div> : <Empty icon={CalendarCheck} title={filtered ? 'Nothing matches' : 'No bookings yet'}>{filtered ? 'Try another status, day or search.' : 'Bookings and walk-ins show up here.'}</Empty>}</Load>
      {id && <Drawer key={id} id={id} onClose={() => f.change({ id: null })} />}
    </>
  );
}

const WHO: Record<string, string> = { customer: 'Customer', washout: 'WashOut team' };
function Drawer({ id, onClose }: { id: string; onClose: () => void }) {
  const key = ['admin', 'booking', id], q = useQuery({ queryKey: key, queryFn: () => get<AdminBooking>(`/admin/bookings/${id}`) }), can = useCan(), cache = useQueryClient(), save = useSave(), toast = useToast(), [ask, setAsk] = useState(false), [reason, setReason] = useState('');
  const cancel = () => save.run(async () => { cache.setQueryData(key, await api('POST', `/admin/bookings/${id}/cancel`, { reason })); cache.invalidateQueries({ queryKey: ['admin', 'bookings'] }); setAsk(false); toast('Booking cancelled'); });
  return (
    <Dialog side title={q.data?.registration ?? 'Booking'} sub={q.data?.vehicleLabel} onClose={onClose}>
      <Load q={q}>{(b) => <>
        <div className="line"><Chip status={b.status} /><span className="muted">{b.source === 'walk_in' ? 'Walk-in' : 'App booking'} · {b.reference}</span></div>
        {b.cancelReason && <p className="sub">{b.cancelReason}</p>}
        <ul className="info">
          <li><CalendarBlank size={22} aria-hidden /><span>{dayLong(b.startsAt)}<br /><b>{time(b.startsAt)} – {time(b.endsAt)}</b></span></li>
          <li><User size={22} weight="fill" aria-hidden /><span>{b.customerId && can('customers') ? <Link to={`/admin/customers/${b.customerId}`}>{b.customerName ?? 'No name given'}</Link> : b.customerName ?? 'No name given'}{b.customerPhone && <><br /><a href={`tel:${b.customerPhone}`}>{phone(b.customerPhone)}</a></>}</span></li>
          <li><MapPin size={22} weight="fill" aria-hidden /><span><Link to={`/admin/businesses/${b.businessId}`}>{b.businessName}</Link><br />{b.locationName}, {b.area}{b.businessPhone && <><br /><a href={`tel:${b.businessPhone}`}>{phone(b.businessPhone)}</a></>}</span></li>
          <li><Garage size={22} weight="fill" aria-hidden /><span>{b.bayName}</span></li>
        </ul>
        <dl className="bill">{b.services.map((s, i) => <div key={i}><dt>{s.name}</dt><dd>{kes(s.priceKes)}</dd></div>)}<div className="total"><dt>Total</dt><dd>{kes(b.totalKes)}</dd></div></dl>
        <h3>History</h3>
        <ol className="timeline">{b.events.map((e, i) => <li key={i}><i><Check size={14} weight="bold" aria-hidden /></i><span><b>{e.type === 'rescheduled' ? 'Time changed' : e.type === 'assigned' ? 'Bay changed' : i === 0 ? 'Booked' : STATUS[e.status].label}</b><small>{e.by ?? WHO[e.role ?? ''] ?? 'Car wash'}{e.reason && `. ${e.reason}`}</small></span><time dateTime={e.at}>{when(e.at)}</time></li>)}</ol>
        {b.canCancel && can('cancel') && <div className="quiet"><Button kind="text" className="red" onClick={() => { setReason(''); save.setError(null); setAsk(true); }}>Cancel booking</Button></div>}
        {ask && <Dialog title="Cancel this booking?" sub={`${b.registration} · ${when(b.startsAt)}`} onClose={() => setAsk(false)} footer={<><Problem>{save.message}</Problem><div className="pair"><Button kind="outline" onClick={() => setAsk(false)}>Keep booking</Button><Button kind="danger" busy={save.busy} disabled={reason.trim().length < 3} onClick={cancel}>Cancel booking</Button></div></>}>
          <TextArea label="Why?" hint="The customer and the car wash will read this." value={reason} onText={setReason} max={200} error={save.field('reason')} /><p className="muted">This can't be undone. The car wash gets an SMS{b.source === 'app' && ', and so does the customer'}.</p></Dialog>}
      </>}</Load>
    </Dialog>
  );
}
