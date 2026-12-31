import { CalendarBlank, ClipboardText, ClockCounterClockwise, DotsThree, Gauge, Pulse, ShieldCheck, SignOut, SlidersHorizontal, Storefront, UserCircle, UsersThree, type Icon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { get } from '../../api.ts';
import { useMine } from '../../business.tsx';
import { Bars } from '../../chart.tsx';
import { dayLong, plural } from '../../format.ts';
import { useSession } from '../../session.tsx';
import type { AdminAbility, AdminOverview } from '../../types.ts';
import { Dialog, Load, Logo, Problem, useSave } from '../../ui.tsx';
import { Account } from '../account.tsx';
import { LegalLinks } from '../legal.tsx';
import { Bookings } from './bookings.tsx';
import { BusinessList, Review } from './businesses.tsx';
import { Customer, Customers } from './customers.tsx';
import { useCan, when } from './parts.tsx';
import { Audit, Controls, Status, Team } from './system.tsx';

interface Item { to: string; label: string; icon: Icon; can?: AdminAbility; end?: boolean }
const NAV: Item[] = [
  { to: '/admin', label: 'Overview', icon: Gauge, can: 'overview', end: true },
  { to: '/admin/businesses', label: 'Businesses', icon: ClipboardText, can: 'businesses' },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarBlank, can: 'bookings' },
  { to: '/admin/customers', label: 'Customers', icon: UsersThree, can: 'customers' },
  { to: '/admin/controls', label: 'Controls', icon: SlidersHorizontal, can: 'controls' },
  { to: '/admin/status', label: 'System status', icon: Pulse, can: 'status' },
  { to: '/admin/team', label: 'WashOut team', icon: ShieldCheck, can: 'team' },
  { to: '/admin/audit', label: 'Audit log', icon: ClockCounterClockwise, can: 'audit' },
  { to: '/admin/account', label: 'Your account', icon: UserCircle },
];
const Tab = ({ i, onClick }: { i: Item; onClick?: () => void }) => <NavLink to={i.to} end={i.end} onClick={onClick}>{({ isActive }) => <><i.icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden /><span>{i.label}</span></>}</NavLink>;

/** Pages for the WashOut team. The API checks the role on every call; this only decides what to draw. */
export default function Admin() {
  const { signOut, me } = useSession(), can = useCan(), out = useSave(), mine = useMine(), path = useLocation().pathname, [more, setMore] = useState(false);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); }, [path]);
  const items = NAV.filter((i) => !i.can || can(i.can)), portal = (onClick?: () => void) => <Link to={mine.data?.businesses.length ? '/' : '/start'} onClick={onClick}><Storefront size={24} aria-hidden /><span>Business portal</span></Link>;
  const pages: [string, AdminAbility, React.ReactNode][] = [
    ['/admin', 'overview', <Overview />], ['/admin/businesses', 'businesses', <BusinessList />], ['/admin/businesses/:id', 'businesses', <Review />], ['/admin/bookings', 'bookings', <Bookings />],
    ['/admin/customers', 'customers', <Customers />], ['/admin/customers/:id', 'customers', <Customer />], ['/admin/controls', 'controls', <Controls />], ['/admin/status', 'status', <Status />], ['/admin/team', 'team', <Team />], ['/admin/audit', 'audit', <Audit />],
  ];
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside><Link to="/admin" className="home"><Logo light suffix="Admin" /></Link><nav aria-label="Main">{items.map((i) => <Tab key={i.to} i={i} />)}{portal()}</nav></aside>
      <main id="main" tabIndex={-1}>
        <div className="phone-top"><Logo suffix="Admin" /></div>
        <div className="content"><div className="enter" key={path}><Routes>
          {pages.filter(([, a]) => can(a)).map(([p, , el]) => <Route key={p} path={p} element={el} />)}<Route path="/admin/account" element={<Account />} /><Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes></div>
          <p className="signed">Signed in as {me?.fullName}. <button type="button" className="link" disabled={out.busy} onClick={() => out.run(signOut)}><SignOut size={16} aria-hidden /> Sign out</button></p><Problem>{out.error?.message}</Problem>
          <LegalLinks />
        </div>
      </main>
      <nav className="bottom" aria-label="Main">{items.slice(0, 4).map((i) => <Tab key={i.to} i={i} />)}<button type="button" onClick={() => setMore(true)}><DotsThree size={24} weight="bold" aria-hidden /><span>More</span></button></nav>
      {more && <Dialog title="More" onClose={() => setMore(false)}><nav className="more">{items.slice(4).map((i) => <Tab key={i.to} i={i} onClick={() => setMore(false)} />)}{portal(() => setMore(false))}</nav></Dialog>}
    </div>
  );
}

function Overview() {
  const can = useCan(), q = useQuery({ queryKey: ['admin', 'overview'], refetchInterval: 60_000, queryFn: () => get<AdminOverview>('/admin/overview') });
  return (
    <>
      <header className="page"><div><h1>Overview</h1><p>{dayLong(new Date())}</p></div></header>
      <Load q={q}>{(o) => {
        const todo = [
          o.waiting > 0 && { to: '/admin/businesses', text: `${plural(o.waiting, 'business', 'businesses')} waiting for review`, note: o.waitingSince && `The first was sent ${when(o.waitingSince)}` },
          o.unconfirmed > 0 && { to: '/admin/bookings?show=upcoming', text: `${plural(o.unconfirmed, 'booking')} not confirmed`, note: 'Starting within 2 hours' },
          o.missed > 0 && { to: '/admin/bookings?show=late', text: `${plural(o.missed, 'booking')} never started`, note: 'The time has passed and the car was not received' },
          o.errors > 0 && can('status') && { to: '/admin/status', text: `${plural(o.errors, 'system error')} in the last 24 hours`, note: 'See what failed' },
        ].filter((x) => !!x);
        return <>
          <section className="card pad"><h2>Needs attention</h2>{todo.length ? <ul className="events">{todo.map((t) => <li key={t.to}><div><Link to={t.to}>{t.text}</Link>{t.note && <small className="block">{t.note}</small>}</div></li>)}</ul> : <p>Nothing right now.</p>}</section>
          <div className="tiles after">{([['Bookings today', o.bookings], ['Walk-ins today', o.walkIns], ['Cancelled today', o.cancelled], ['Cars at a car wash now', o.onSite], ['Approved businesses', o.approved], ['Customers', o.customers, `${o.newCustomers} new in 7 days`]] as [string, number, string?][]).map(([l, v, n]) => <div key={l} className="card tile"><p>{l}</p><strong>{v.toLocaleString('en-US')}</strong>{n && <small>{n}</small>}</div>)}</div>
          <div className="after"><Bars title="Bookings by day" days={o.days.map((d) => ({ date: d.date, count: d.bookings }))} one="booking" many="bookings" /></div>
        </>;
      }}</Load>
    </>
  );
}
