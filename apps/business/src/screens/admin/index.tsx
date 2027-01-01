import { CalendarBlank, ClipboardText, ClockCounterClockwise, Coins, DotsThree, Gauge, MagnifyingGlass, Pulse, ShieldCheck, SignOut, SlidersHorizontal, Star, Storefront, UserCircle, UsersThree, type Icon } from '@phosphor-icons/react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { useMine } from '../../business.tsx';
import { Command, everywhere, mac, useShortcut } from '../../command.tsx';
import { useSession } from '../../session.tsx';
import type { AdminAbility } from '../../types.ts';
import { Dialog, IconButton, Logo, Problem, useSave } from '../../ui.tsx';
import { Account } from '../account.tsx';
import { LegalLinks } from '../legal.tsx';
import { Bookings } from './bookings.tsx';
import { BusinessList, Review } from './businesses.tsx';
import { Customer, Customers } from './customers.tsx';
import { Finance } from './finance.tsx';
import { Overview } from './overview.tsx';
import { useCan } from './parts.tsx';
import { Reviews } from './reviews.tsx';
import { Audit, Controls, Status, Team } from './system.tsx';

interface Item { to: string; label: string; icon: Icon; can?: AdminAbility; end?: boolean; group?: string }
const NAV: Item[] = [
  { to: '/admin', label: 'Overview', icon: Gauge, can: 'overview', end: true },
  { to: '/admin/businesses', label: 'Businesses', icon: ClipboardText, can: 'businesses' },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarBlank, can: 'bookings' },
  { to: '/admin/customers', label: 'Customers', icon: UsersThree, can: 'customers' },
  { to: '/admin/reviews', label: 'Reviews', icon: Star, can: 'reviews' },
  { to: '/admin/finance', label: 'Finance', icon: Coins, can: 'finance', group: 'Money' },
  { to: '/admin/controls', label: 'Controls', icon: SlidersHorizontal, can: 'controls', group: 'Platform' },
  { to: '/admin/status', label: 'System status', icon: Pulse, can: 'status', group: 'Platform' },
  { to: '/admin/team', label: 'WashOut team', icon: ShieldCheck, can: 'team', group: 'Platform' },
  { to: '/admin/audit', label: 'Audit log', icon: ClockCounterClockwise, can: 'audit', group: 'Platform' },
  { to: '/admin/account', label: 'Your account', icon: UserCircle, group: 'You' },
];
const Tab = ({ i, onClick }: { i: Item; onClick?: () => void }) => <NavLink to={i.to} end={i.end} onClick={onClick}>{({ isActive }) => <><i.icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden /><span>{i.label}</span></>}</NavLink>;

/** Pages for the WashOut team. The API checks the role on every call; this only decides what to draw. */
export default function Admin() {
  const { signOut, me } = useSession(), can = useCan(), out = useSave(), mine = useMine(), path = useLocation().pathname, [more, setMore] = useState(false), [finding, setFinding] = useState(false);
  const find = useCallback(() => setFinding(true), []); useShortcut(find);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); }, [path]);
  const items = NAV.filter((i) => !i.can || can(i.can)), portal = (onClick?: () => void) => <Link to={mine.data?.businesses.length ? '/' : '/start'} onClick={onClick}><Storefront size={24} aria-hidden /><span>Business portal</span></Link>;
  const pages: [string, AdminAbility, React.ReactNode][] = [
    ['/admin', 'overview', <Overview />], ['/admin/businesses', 'businesses', <BusinessList />], ['/admin/businesses/:id', 'businesses', <Review />], ['/admin/bookings', 'bookings', <Bookings />],
    ['/admin/customers', 'customers', <Customers />], ['/admin/customers/:id', 'customers', <Customer />], ['/admin/reviews', 'reviews', <Reviews />], ['/admin/finance', 'finance', <Finance />], ['/admin/controls', 'controls', <Controls />], ['/admin/status', 'status', <Status />], ['/admin/team', 'team', <Team />], ['/admin/audit', 'audit', <Audit />],
  ];
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside><Link to="/admin" className="home"><Logo suffix="Admin" /></Link><button type="button" className="find" onClick={find}><MagnifyingGlass size={18} aria-hidden /><span>Search</span><kbd>{mac ? '⌘' : 'Ctrl'} K</kbd></button><nav aria-label="Main">{items.map((i, n) => <Fragment key={i.to}>{i.group && i.group !== items[n - 1]?.group && <p>{i.group}</p>}<Tab i={i} /></Fragment>)}{portal()}</nav></aside>
      <main id="main" tabIndex={-1}>
        <div className="phone-top"><Logo suffix="Admin" /><IconButton icon={MagnifyingGlass} label="Search" onClick={find} /></div>
        <div className="content"><div className="enter" key={path}><Routes>
          {pages.filter(([, a]) => can(a)).map(([p, , el]) => <Route key={p} path={p} element={el} />)}<Route path="/admin/account" element={<Account />} /><Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes></div>
          <p className="signed">Signed in as {me?.fullName}. <button type="button" className="link" disabled={out.busy} onClick={() => out.run(signOut)}><SignOut size={16} aria-hidden /> Sign out</button></p><Problem>{out.error?.message}</Problem>
        </div>
        <LegalLinks />
      </main>
      <nav className="bottom" aria-label="Main">{items.slice(0, 4).map((i) => <Tab key={i.to} i={i} />)}<button type="button" onClick={() => setMore(true)}><DotsThree size={24} weight="bold" aria-hidden /><span>More</span></button></nav>
      {finding && <Command scope="admin" look={everywhere} hint={can('customers') ? 'Car wash, plate, booking, customer or page' : 'Car wash, plate, booking or page'} pages={items} onClose={() => setFinding(false)} />}
      {more && <Dialog title="More" onClose={() => setMore(false)}><nav className="more">{items.slice(4).map((i) => <Tab key={i.to} i={i} onClick={() => setMore(false)} />)}{portal(() => setMore(false))}</nav></Dialog>}
    </div>
  );
}
