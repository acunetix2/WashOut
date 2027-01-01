import { CalendarBlank, Car, CaretLeft, CaretRight, Check, Garage, Phone, User } from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, get } from '../api.ts';
import { useBusiness, useCategories } from '../business.tsx';
import { STATUS, actionLabel, actions, addDays, dayLong, dayShort, isoDate, kes, noon, phone, time, today } from '../format.ts';
import type { Booking, Status } from '../types.ts';
import { Button, Chip, Dialog, Field, IconButton, Load, Problem, Select, Switch, useSave, useToast } from '../ui.tsx';

/** Changes a booking and refreshes every list. If someone else got there first, the lists show what they did. */
export function useBookingActions() {
  const cache = useQueryClient(), save = useSave(), toast = useToast();
  const run = (work: () => Promise<Booking>, said: string) => save.run(async () => {
    try { const b = await work(); cache.setQueryData(['booking', b.id], b); toast(said); return b; }
    finally { cache.invalidateQueries({ queryKey: ['bookings'] }); cache.invalidateQueries({ queryKey: ['booking'] }); cache.invalidateQueries({ queryKey: ['report'] }); }
  });
  return { ...save, set: (b: Booking, status: Status, reason?: string) => run(() => api('POST', `/business/bookings/${b.id}/status`, { status, reason }), `${b.registration}: ${STATUS[status].label.toLowerCase()}`), run };
}

function Move({ booking: b, onClose }: { booking: Booking; onClose: () => void }) {
  const act = useBookingActions(), [date, setDate] = useState(isoDate(new Date(b.startsAt)) < today() ? today() : isoDate(new Date(b.startsAt))), [pick, setPick] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['slots', b.id, date], queryFn: () => get<{ slots: { startsAt: string; available: boolean }[] }>(`/business/bookings/${b.id}/slots?date=${date}`) });
  return (
    <Dialog title="Move booking" sub={`${b.registration} · now ${dayShort(b.startsAt)}, ${time(b.startsAt)}`} onClose={onClose}
      footer={<Button wide disabled={!pick} busy={act.busy} onClick={() => act.run(() => api('POST', `/business/bookings/${b.id}/move`, { startsAt: pick }), 'Booking moved').then((ok) => { if (ok) onClose(); else { setPick(null); q.refetch(); } })}>{pick ? `Move to ${time(pick)}` : 'Choose a time'}</Button>}>
      <DayPicker date={date} min={today()} onChange={(d) => { setDate(d); setPick(null); }} />
      <Load q={q}>{({ slots }) => slots.some((s) => s.available)
        ? <div className="slots" role="group" aria-label="Start time">{slots.map((s) => <button key={s.startsAt} type="button" disabled={!s.available} aria-pressed={pick === s.startsAt} onClick={() => setPick(s.startsAt)}>{time(s.startsAt)}</button>)}</div>
        : <p className="sub">No free times on this day. Try another day.</p>}</Load>
      <Problem>{act.error?.message}</Problem>{b.source === 'app' && <p className="hint">The customer gets a message with the new time.</p>}
    </Dialog>
  );
}

const REASONS = ['Customer did not arrive', 'Customer asked to cancel', 'Car wash is closed', 'Equipment problem'];
function Cancel({ booking: b, onClose }: { booking: Booking; onClose: () => void }) {
  const act = useBookingActions(), [why, setWhy] = useState(''), [other, setOther] = useState('');
  const reason = why === 'other' ? other.trim() : why;
  return (
    <Dialog title="Cancel this booking?" sub={`${b.registration} · ${time(b.startsAt)}`} onClose={onClose}
      footer={<div className="pair"><Button kind="outline" onClick={onClose}>Keep booking</Button><Button kind="danger" busy={act.busy} disabled={reason.length < 3} onClick={() => act.set(b, 'cancelled', reason).then((ok) => ok && onClose())}>Cancel booking</Button></div>}>
      <Select label="Reason" value={why} onText={setWhy}><option value="" disabled>Choose a reason</option>{REASONS.map((r) => <option key={r}>{r}</option>)}<option value="other">Something else</option></Select>
      {why === 'other' && <Field label="Tell us why" value={other} onText={setOther} maxLength={200} autoFocus />}
      <Problem>{act.error?.message}</Problem><p className="hint">This can't be undone.{b.source === 'app' && ' The customer gets a message.'}</p>
    </Dialog>
  );
}

export function BookingDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { business, can } = useBusiness(), act = useBookingActions(), [sub, setSub] = useState<'move' | 'cancel' | null>(null);
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => get<Booking>(`/business/bookings/${id}`) });
  const b = q.data, a = b && actions(b, can('desk')), bays = business.locations.find((l) => l.id === b?.locationId)?.bays ?? [];
  const holds = b && !['completed', 'ready_for_collection', 'collected', 'cancelled'].includes(b.status);
  return (
    <Dialog side title={b?.registration ?? 'Booking'} sub={b && `${b.vehicleLabel} · ${b.categoryName}`} onClose={onClose} footer={b && a && (a.main || a.other.length > 0) ? <>
      <Problem>{act.error?.message}</Problem>
      {a.main && <Button wide busy={act.busy} onClick={() => act.set(b, a.main!)}>{actionLabel(b.status, a.main)}</Button>}
      {a.other.length > 0 && <div className="pair">{a.other.map((s) => <Button key={s} kind="outline" disabled={act.busy} onClick={() => act.set(b, s)}>{actionLabel(b.status, s)}</Button>)}</div>}
    </> : undefined}>
      <Load q={q}>{(b) => <>
        <div className="line"><Chip status={b.status} /><span className="muted">{b.source === 'walk_in' ? 'Walk-in' : 'App booking'} · {b.reference}</span></div>
        {b.cancelReason && <p className="sub">{b.cancelReason}</p>}
        <ul className="info">
          <li><CalendarBlank size={22} aria-hidden /><span>{dayLong(b.startsAt)}<br /><b>{time(b.startsAt)} – {time(b.endsAt)}</b></span></li>
          {can('desk') && <li><User size={22} weight="fill" aria-hidden /><span>{b.customerName ?? 'No name given'}{b.customerPhone && <><br /><a href={`tel:${b.customerPhone}`}><Phone size={16} weight="fill" aria-hidden /> {phone(b.customerPhone)}</a></>}</span></li>}
          {b.vehicleNotes && <li><Car size={22} weight="fill" aria-hidden /><span>{b.vehicleNotes}</span></li>}
          <li><Garage size={22} weight="fill" aria-hidden />{holds && can('assign') && bays.length > 1
            ? <Select label="Bay" value={b.bayId} disabled={act.busy} onText={(bayId) => act.run(() => api('PUT', `/business/bookings/${b.id}/assign`, { bayId }), 'Bay changed')}>{bays.filter((x) => x.active || x.id === b.bayId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
            : <span>{b.bayName}{business.locations.length > 1 && ` · ${b.locationName}`}</span>}</li>
        </ul>
        <dl className="bill">{b.services.map((s) => <div key={s.serviceId}><dt>{s.name}</dt><dd>{kes(s.priceKes)}</dd></div>)}{b.rewardKes > 0 && <div><dt>Free wash from loyalty card</dt><dd>-{kes(b.rewardKes)}</dd></div>}<div className="total"><dt>Total</dt><dd>{kes(b.totalKes)}</dd></div></dl>
        <h3>History</h3>
        <ol className="timeline">{b.events.map((e, i) => <li key={i}><i><Check size={14} weight="bold" aria-hidden /></i><span><b>{e.type === 'rescheduled' ? 'Time changed' : e.type === 'assigned' ? 'Bay changed' : e.status === 'pending_confirmation' ? 'Booked' : STATUS[e.status].label}</b><small>{e.by}</small></span><time dateTime={e.at}>{isoDate(new Date(e.at)) === today() ? time(e.at) : `${dayShort(e.at)}, ${time(e.at)}`}</time></li>)}</ol>
        {can('desk') && (['pending_confirmation', 'confirmed'].includes(b.status) || actions(b, true).cancel) && <div className="quiet">
          {['pending_confirmation', 'confirmed'].includes(b.status) && <Button kind="text" onClick={() => setSub('move')}>Move to another time</Button>}
          {actions(b, true).cancel && <Button kind="text" className="red" onClick={() => setSub('cancel')}>Cancel booking</Button>}
        </div>}
      </>}</Load>
      {b && sub === 'move' && <Move booking={b} onClose={() => setSub(null)} />}
      {b && sub === 'cancel' && <Cancel booking={b} onClose={() => setSub(null)} />}
    </Dialog>
  );
}

export function DayPicker({ date, onChange, min }: { date: string; onChange: (d: string) => void; min?: string }) {
  const t = today();
  return (
    <div className="day">
      <IconButton icon={CaretLeft} label="Previous day" disabled={!!min && date <= min} onClick={() => onChange(addDays(date, -1))} />
      <label><b>{date === t ? 'Today' : date === addDays(t, 1) ? 'Tomorrow' : date === addDays(t, -1) ? 'Yesterday' : dayShort(noon(date))}</b><input type="date" aria-label="Choose a date" value={date} min={min} onChange={(e) => e.target.value && onChange(e.target.value)} /></label>
      <IconButton icon={CaretRight} label="Next day" onClick={() => onChange(addDays(date, 1))} />
    </div>
  );
}

interface Plan { bayName: string; startsAt: string; endsAt: string; totalKes: number; now: boolean }
export function WalkIn({ onClose }: { onClose: () => void }) {
  const { business, location } = useBusiness(), categories = useCategories(), act = useBookingActions();
  const open = business.locations.filter((l) => l.active), [locId, setLoc] = useState(location?.active ? location.id : open[0]?.id ?? '');
  const [v, set] = useState({ registration: '', vehicleLabel: '', name: '', phone: '' }), [categoryId, setCategory] = useState(''), [picked, setPicked] = useState<string[]>([]);
  // One key for this form: a second tap or a retry after a lost reply cannot add the car twice.
  const key = useRef(crypto.randomUUID());
  const offered = business.services.filter((s) => s.active).flatMap((s) => { const p = s.prices.find((x) => x.locationId === locId && x.categoryId === categoryId); return p ? [{ ...s, priceKes: p.priceKes }] : []; });
  const ids = picked.filter((id) => offered.some((s) => s.id === id));
  const plan = useQuery({ queryKey: ['bookings', 'plan', locId, categoryId, ...ids], enabled: ids.length > 0, refetchInterval: 30_000, queryFn: () => api<Plan>('POST', `/business/locations/${locId}/walk-ins/plan`, { categoryId, serviceIds: ids }) });
  useEffect(() => { if (!categoryId && categories.data?.[0]) setCategory(categories.data[0].id); }, [categories.data, categoryId]);
  const p = ids.length ? plan.data : undefined;
  const go = () => act.run(() => api('POST', `/business/locations/${locId}/walk-ins`, { ...v, name: v.name || undefined, categoryId, serviceIds: ids, requestKey: key.current }), `${v.registration.toUpperCase()} added`).then((ok) => ok && onClose());
  return (
    <Dialog side title="Add walk-in" onClose={onClose} footer={<>
      {p && <div className="plan" role="status"><span>{p.now ? <><b>Can start now</b> in {p.bayName}</> : <><b>Next free at {time(p.startsAt)}</b>{isoDate(new Date(p.startsAt)) !== today() && `, ${dayShort(p.startsAt)}`} in {p.bayName}</>}<small>Done by about {time(p.endsAt)}</small></span><b>{kes(p.totalKes)}</b></div>}
      <Problem>{act.message ?? (plan.error instanceof ApiError ? plan.error.message : null)}</Problem>
      <Button wide busy={act.busy} disabled={!ids.length || !v.registration.trim() || !v.vehicleLabel.trim()} onClick={go}>Add walk-in</Button></>}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (ids.length) go(); }}>
        {open.length > 1 && <Select label="Location" value={locId} onText={setLoc}>{open.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}
        <Field label="Number plate" className="plate-input" value={v.registration} onText={(registration) => set({ ...v, registration: registration.toUpperCase() })} autoCapitalize="characters" autoComplete="off" autoFocus maxLength={12} placeholder="KDL 123A" error={act.field('registration')} />
        <Field label="Make and model" value={v.vehicleLabel} onText={(vehicleLabel) => set({ ...v, vehicleLabel })} autoComplete="off" maxLength={80} placeholder="Toyota Corolla" error={act.field('vehicleLabel')} />
        <Load q={categories} rows={1}>{(list) => <Select label="Vehicle type" value={categoryId} onText={setCategory}>{list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Load>
        <fieldset className="pick"><legend>Services</legend>{offered.length ? offered.map((s) => <Switch key={s.id} on={ids.includes(s.id)} onChange={(on) => setPicked(on ? [...picked, s.id] : picked.filter((x) => x !== s.id))} label={<><b>{s.name}</b><em>{kes(s.priceKes)}</em></>} />) : <p className="sub">No services priced for this vehicle type.</p>}</fieldset>
        <Field label="Customer name (optional)" value={v.name} onText={(name) => set({ ...v, name })} autoComplete="off" maxLength={80} />
        <Field label="Customer phone (optional)" type="tel" value={v.phone} onText={(ph) => set({ ...v, phone: ph })} autoComplete="off" error={act.field('phone')} /><button type="submit" hidden />
      </form>
    </Dialog>
  );
}
