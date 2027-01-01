import { CalendarCheck, Car, ClockCountdown, Key, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { get } from '../api.ts';
import { BayTimeline, useNow } from '../bays.tsx';
import { useBusiness } from '../business.tsx';
import { actionLabel, actions, dayShort, isoDate, kes, plural, time, today } from '../format.ts';
import type { Booking, Status } from '../types.ts';
import { Button, Chip, Empty, Load, Problem, Tabs } from '../ui.tsx';
import { BookingDrawer, DayPicker, WalkIn, useBookingActions } from './booking.tsx';

const useBookings = (date: string, open: boolean) => {
  const { business, location } = useBusiness();
  return useQuery({ queryKey: ['bookings', business.id, location?.id, date, open], refetchInterval: 20_000, placeholderData: keepPreviousData,
    queryFn: () => get<{ items: Booking[] }>(`/business/bookings?businessId=${business.id}&date=${date}&open=${open}${location ? `&locationId=${location.id}` : ''}`).then((r) => r.items) });
};
/** The open booking is in the address, so Back closes it and a link can be shared with a colleague. */
function useOpen() {
  const [q, set] = useSearchParams();
  const change = (id: string | null) => set((p) => { if (id) p.set('booking', id); else p.delete('booking'); return p; }, { replace: !id });
  return { id: q.get('booking'), open: change };
}

const COLUMNS: { title: string; icon: typeof Car; has: Status[]; none: string }[] = [
  { title: 'Arriving', icon: ClockCountdown, has: ['pending_confirmation', 'confirmed'], none: 'No more arrivals today' },
  { title: 'At the car wash', icon: Car, has: ['vehicle_received', 'waiting', 'washing', 'quality_inspection', 'completed'], none: 'No vehicles here right now' },
  { title: 'Ready to collect', icon: Key, has: ['ready_for_collection'], none: 'Nothing waiting for collection' },
];

function JobCard({ b, onOpen }: { b: Booking; onOpen: () => void }) {
  const { can, business } = useBusiness(), act = useBookingActions(), { main } = actions(b, can('desk'));
  const old = isoDate(new Date(b.startsAt)) < today(), late = b.status === 'confirmed' && Date.parse(b.startsAt) < Date.now() - 5 * 60_000;
  return (
    <li className="job">
      <button type="button" className="open" onClick={onOpen} aria-label={`Open ${b.registration}`}>
        <span className="line"><b className="plate">{b.registration}</b><Chip status={b.status} /></span>
        <span className="veh">{b.vehicleLabel}</span><span className="srv">{b.services.map((s) => s.name).join(' + ')}</span>
        <span className="meta"><b className={late || old ? 'late' : ''}>{old && `${dayShort(b.startsAt)}, `}{time(b.startsAt)}{late && ' · Late'}</b><span>{b.bayName}{business.locations.length > 1 && ` · ${b.locationName}`}</span>{b.source === 'walk_in' && <span>Walk-in</span>}</span>
      </button>
      {main && <Button kind="soft" wide busy={act.busy} onClick={() => act.set(b, main)}>{actionLabel(b.status, main)}</Button>}
      <Problem>{act.error?.message}</Problem>
    </li>
  );
}

/** The five numbers a manager asks for first. */
function Pulse({ items }: { items: Booking[] }) {
  const { business, location } = useBusiness(), now = useNow(), t = today(), mine = items.filter((b) => isoDate(new Date(b.startsAt)) === t && b.status !== 'cancelled');
  const done = mine.filter((b) => FILTERS.completed!.includes(b.status)), here = items.filter((b) => COLUMNS[1]!.has.includes(b.status)), next = mine.filter((b) => b.status === 'confirmed').sort((a, b) => a.startsAt.localeCompare(b.startsAt)).find((b) => Date.parse(b.startsAt) >= now);
  const bays = (location ? [location] : business.locations.filter((l) => l.active)).flatMap((l) => l.bays.filter((b) => b.active)), busy = new Set(items.filter((b) => ['washing', 'quality_inspection'].includes(b.status)).map((b) => b.bayId));
  const cells: [string, string, string][] = [
    ['Washed today', String(done.length), `${kes(done.reduce((n, b) => n + b.totalKes, 0))} by your prices`], ['Still to come', String(mine.filter((b) => COLUMNS[0]!.has.includes(b.status)).length), next ? `Next at ${time(next.startsAt)}` : 'Nobody booked'],
    ['At the car wash', String(here.length), `${here.filter((b) => b.status === 'washing').length} being washed`], ['Bays not washing', `${bays.filter((b) => !busy.has(b.id)).length} of ${bays.length}`, busy.size ? 'Right now' : 'All clear'],
    ['Ready to collect', String(items.filter((b) => b.status === 'ready_for_collection').length), 'Waiting for their owner'],
  ];
  return <dl className="pulse">{cells.map(([l, v, n]) => <div key={l}><dt>{l}</dt><dd>{v}<small>{n}</small></dd></div>)}</dl>;
}

export function Today() {
  const { can, business, location } = useBusiness(), t = today(), q = useBookings(t, true), sel = useOpen(), [adding, setAdding] = useState(false), [col, setCol] = useState('0');
  const items = q.data ?? [], finished = items.filter((b) => b.status === 'collected').length;
  const add = can('desk') && <Button icon={Plus} onClick={() => setAdding(true)}>Add walk-in</Button>;
  return (
    <>
      <header className="page"><div><h1>Today</h1><p>{dayShort(new Date())}{q.data && ` · ${plural(finished, 'vehicle')} collected`}</p></div>{add}</header>
      <Load q={q}>{(items) => {
        const lists = COLUMNS.map((c) => items.filter((b) => c.has.includes(b.status)));
        return <>
          <Pulse items={items} />
          <BayTimeline locations={location ? [location] : business.locations.filter((l) => l.active)} bookings={items} onOpen={sel.open} />
          <div className="only-phone"><Tabs label="Show" value={col} onChange={setCol} options={COLUMNS.map((c, i) => [String(i), `${['Arriving', 'Here', 'Ready'][i]} ${lists[i]!.length}`])} /></div>
          <div className="board">{COLUMNS.map((c, i) => (
            <section key={c.title} className={String(i) === col ? 'on' : ''} aria-label={c.title}><h2><c.icon size={20} weight="fill" aria-hidden />{c.title}<span>{lists[i]!.length}</span></h2>
              {lists[i]!.length ? <ul>{lists[i]!.map((b) => <JobCard key={b.id} b={b} onOpen={() => sel.open(b.id)} />)}</ul> : <p className="none">{c.none}</p>}</section>
          ))}</div>
        </>;
      }}</Load>
      {sel.id && <BookingDrawer key={sel.id} id={sel.id} onClose={() => sel.open(null)} />}
      {adding && <WalkIn onClose={() => setAdding(false)} />}
    </>
  );
}

type Filter = 'all' | 'upcoming' | 'active' | 'completed' | 'cancelled';
const FILTERS: Record<Filter, Status[] | null> = { all: null, upcoming: COLUMNS[0]!.has, active: ['vehicle_received', 'waiting', 'washing', 'quality_inspection'], completed: ['completed', 'ready_for_collection', 'collected'], cancelled: ['cancelled'] };
export function Bookings() {
  const [date, setDate] = useState(today()), [filter, setFilter] = useState<Filter>('all'), [find, setFind] = useState(''), q = useBookings(date, false), sel = useOpen(), { can, business } = useBusiness();
  const word = find.replace(/\s/g, '').toUpperCase();
  return (
    <>
      <header className="page"><h1>Bookings</h1><DayPicker date={date} onChange={setDate} /></header>
      <div className="tools"><Tabs label="Status" value={filter} onChange={setFilter} options={[['all', 'All'], ['upcoming', 'Upcoming'], ['active', 'Active'], ['completed', 'Completed'], ['cancelled', 'Cancelled']]} />
        <label className="search"><MagnifyingGlass size={20} aria-hidden /><input type="search" placeholder="Plate or reference" aria-label="Find by plate or reference" value={find} onChange={(e) => setFind(e.target.value)} /></label></div>
      <Load q={q}>{(items) => {
        const list = items.filter((b) => (!FILTERS[filter] || FILTERS[filter].includes(b.status)) && (!word || b.registration.replace(/\s/g, '').includes(word) || b.reference.includes(word)));
        return list.length ? (<>
          <p className="count">{plural(list.length, 'booking')}<span>{kes(list.filter((b) => b.status !== 'cancelled').reduce((n, b) => n + b.totalKes, 0))}</span></p>
          <ul className={`list${q.isPlaceholderData ? ' stale' : ''}`}>{list.map((b) => (
            <li key={b.id}><button type="button" onClick={() => sel.open(b.id)}>
              <b className="t">{time(b.startsAt)}</b><span className="v"><b className="plate">{b.registration}</b><small>{b.vehicleLabel}</small></span>
              <span className="s">{b.services.map((s) => s.name).join(' + ')}<small>{[b.source === 'walk_in' ? 'Walk-in' : 'App', b.bayName, business.locations.length > 1 && b.locationName, can('desk') && b.customerName].filter(Boolean).join(' · ')}</small></span>
              <Chip status={b.status} /><b className="k">{kes(b.totalKes)}</b></button></li>))}</ul></>
        ) : <Empty icon={CalendarCheck} title={items.length ? 'Nothing matches' : 'No bookings on this day'}>{items.length ? 'Try another filter or plate.' : 'App bookings and walk-ins show up here.'}</Empty>;
      }}</Load>
      {sel.id && <BookingDrawer key={sel.id} id={sel.id} onClose={() => sel.open(null)} />}
    </>
  );
}
