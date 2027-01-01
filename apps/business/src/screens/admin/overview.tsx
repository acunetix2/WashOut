import { CheckCircle } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { get } from '../../api.ts';
import { Bars, Figures } from '../../chart.tsx';
import { useNow } from '../../bays.tsx';
import { cents, change, dayLong, kes, plural, time } from '../../format.ts';
import type { AdminFinance, AdminLive, AdminOverview } from '../../types.ts';
import { Load } from '../../ui.tsx';
import { useCan, when } from './parts.tsx';

const WHAT: Record<AdminLive['feed'][number]['what'], string> = { booked: 'booked at', moved: 'moved to another time at', vehicle_received: 'arrived at', collected: 'washed and collected from', cancelled: 'cancelled at' };
const ago = (at: string, now: number) => { const m = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000)); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : when(at); };

export function Overview() {
  const can = useCan(), now = useNow(), money = can('finance'), q = useQuery({ queryKey: ['admin', 'overview'], refetchInterval: 60_000, queryFn: () => get<AdminOverview>('/admin/overview') });
  const live = useQuery({ queryKey: ['admin', 'live'], refetchInterval: 15_000, queryFn: () => get<AdminLive>('/admin/live') });
  const f = useQuery({ queryKey: ['admin', 'finance', 30], enabled: money, queryFn: () => get<AdminFinance>('/admin/finance?days=30') }).data, than = 'the 30 days before';
  return (
    <>
      <header className="page"><div><h1>Overview</h1><p>{dayLong(new Date())}</p></div></header>
      <Load q={q}>{(o) => {
        const todo = [
          o.waiting > 0 && { to: '/admin/businesses', text: `${plural(o.waiting, 'business', 'businesses')} waiting for review`, note: o.waitingSince && `The first was sent ${when(o.waitingSince)}` },
          o.unconfirmed > 0 && { to: '/admin/bookings?show=upcoming', text: `${plural(o.unconfirmed, 'booking')} not confirmed`, note: 'Starting within 2 hours' },
          o.missed > 0 && { to: '/admin/bookings?show=late', text: `${plural(o.missed, 'booking')} never started`, note: 'The time has passed and the car was not received' },
          o.errors > 0 && can('status') && { to: '/admin/status', text: `${plural(o.errors, 'system error')} in the last 24 hours`, note: 'See what failed' },
        ].filter((x) => !!x), watch = live.data?.watch ?? [];
        return <>
          <Figures cells={[
            ...(f ? [["WashOut's income, 30 days", cents(f.now.incomeCents), change(f.now.incomeCents, f.before.incomeCents, than) ?? 'Commission and monthly plans'], ['Paid in the app, 30 days', kes(f.now.paidKes), change(f.now.paidKes, f.before.paidKes, than) ?? plural(f.now.payments, 'payment')]] as [string, string, string][] : []),
            ['Bookings today', o.bookings, `${plural(o.walkIns, 'walk-in')}, ${o.cancelled} cancelled`], ['At a car wash now', o.onSite, `${plural(o.approved, 'approved car wash', 'approved car washes')}`], ['Customers', o.customers, `${o.newCustomers} new in 7 days`],
          ]} />
          <div className="desk">
            <div>
              <section><h2>Needs attention</h2>{todo.length ? <ul className="events">{todo.map((t) => <li key={t.to}><div><Link to={t.to}>{t.text}</Link>{t.note && <small className="block">{t.note}</small>}</div></li>)}</ul> : <p className="calm"><CheckCircle size={20} weight="fill" aria-hidden /> Nothing right now.</p>}</section>
              {watch.length > 0 && <section><h2>Car washes to call</h2><ul className="events">{watch.map((w) => <li key={w.id}><div><Link to={`/admin/businesses/${w.id}`}>{w.name}</Link>{w.reasons.map((r) => <small key={r} className="block">{r}</small>)}</div>{w.area && <span className="nowrap">{w.area}</span>}</li>)}</ul></section>}
              <Bars title="Bookings by day" days={o.days.map((d) => ({ date: d.date, count: d.bookings }))} one="booking" many="bookings" />
            </div>
            <section className="feed" aria-label="Happening now"><h2>Happening now</h2><Load q={live}>{({ feed }) => feed.length ? <ul>{feed.map((e) => <li key={e.id} data-what={e.what}><i aria-hidden /><div><Link to={`/admin/bookings?id=${e.bookingId}`}><b className="plate">{e.registration}</b></Link> {WHAT[e.what]} {e.businessName}
              <small className="block">{ago(e.at, now)}{e.what === 'booked' || e.what === 'moved' ? ` · for ${when(e.startsAt)}` : e.what === 'collected' ? ` · ${kes(e.totalKes)}` : ''}{e.source === 'walk_in' && ' · walk-in'}</small></div></li>)}</ul> : <p>Bookings show up here as they happen.</p>}</Load>
              {live.dataUpdatedAt > 0 && <p className="muted">Updated at {time(new Date(live.dataUpdatedAt))}</p>}</section>
          </div>
        </>;
      }}</Load>
    </>
  );
}
