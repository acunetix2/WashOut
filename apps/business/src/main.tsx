import { CalendarBlank, CaretUpDown, ChartBar, Drop, DotsThree, Garage, ListChecks, MagnifyingGlass, MapPin, ShieldCheck, Star, Storefront, UserCircle, UsersThree, Wallet, WifiSlash, type Icon } from '@phosphor-icons/react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, StrictMode, Suspense, lazy, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import '../../../packages/web-ui/src/tokens.css';
import './styles.css';
import { ApiError, get } from './api.ts';
import { BusinessContext, useMine } from './business.tsx';
import { Command, inBusiness, mac, useShortcut } from './command.tsx';
import { SessionProvider, useSession } from './session.tsx';
import { Account } from './screens/account.tsx';
import { CreateAccount, FinishAccount, Recover, SignIn } from './screens/auth.tsx';
import { LegalLinks, Privacy, Terms } from './screens/legal.tsx';
import { Customers } from './screens/customers.tsx';
import { Details, Locations, Reports, Services, Team } from './screens/manage.tsx';
import { Payments } from './screens/payments.tsx';
import { Invites, Setup, Start } from './screens/setup.tsx';
import { Bookings, Today } from './screens/work.tsx';
import type { Ability, Business } from './types.ts';
import { Button, Dialog, Empty, IconButton, Load, Loader, Logo, ToastProvider } from './ui.tsx';

// Only the WashOut team downloads the admin pages.
const Admin = lazy(() => import('./screens/admin/index.tsx'));
const remember = { get: (k: string) => { try { return localStorage.getItem(`washout.${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`washout.${k}`, v); } catch { /* private mode */ } } };
const useOnline = () => useSyncExternalStore((f) => { addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, () => navigator.onLine);

interface Item { to: string; label: string; icon: Icon; can: Ability; open?: boolean; group: string }
const NAV: Item[] = [
  { to: '/setup', label: 'Setup', icon: ListChecks, can: 'work', group: '' },
  { to: '/today', label: 'Today', icon: Garage, can: 'work', open: true, group: '' },
  { to: '/bookings', label: 'Bookings', icon: CalendarBlank, can: 'work', open: true, group: '' },
  { to: '/customers', label: 'Customers', icon: Star, can: 'reports', open: true, group: '' },
  { to: '/payments', label: 'Payments', icon: Wallet, can: 'reports', open: true, group: 'Money' },
  { to: '/reports', label: 'Reports', icon: ChartBar, can: 'reports', open: true, group: 'Money' },
  { to: '/services', label: 'Services', icon: Drop, can: 'setup', group: 'Your car wash' },
  { to: '/locations', label: 'Locations', icon: MapPin, can: 'setup', group: 'Your car wash' },
  { to: '/team', label: 'Team', icon: UsersThree, can: 'team', group: 'Your car wash' },
  { to: '/business', label: 'Business details', icon: Storefront, can: 'setup', group: 'Your car wash' },
  { to: '/account', label: 'Your account', icon: UserCircle, can: 'work', group: 'You' },
];
const Tab = ({ i, onClick }: { i: Item; onClick?: () => void }) => <NavLink to={i.to} onClick={onClick}>{({ isActive }) => <><i.icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden /><span>{i.label}</span></>}</NavLink>;

function Shell() {
  const { me } = useSession();
  const mine = useMine(), cache = useQueryClient(), path = useLocation().pathname, online = useOnline();
  const [chosen, setChosen] = useState(() => remember.get('business')), [locId, setLocId] = useState(() => remember.get('location')), [more, setMore] = useState(false), [finding, setFinding] = useState(false);
  const id = mine.data?.businesses.find((b) => b.id === chosen)?.id ?? mine.data?.businesses[0]?.id;
  const q = useQuery({ queryKey: ['business', id], enabled: !!id, queryFn: () => get<Business>(`/business/${id}`), refetchInterval: (x) => (x.state.data?.status === 'submitted' ? 30_000 : false) });
  const find = useCallback(() => setFinding(true), []); useShortcut(find);
  // Removed from the team while signed in: look up the list again.
  const gone = q.error instanceof ApiError && q.error.status === 404;
  useEffect(() => { if (gone) cache.invalidateQueries({ queryKey: ['mine'] }); }, [gone, cache]);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); }, [path]);
  const b = q.data, location = b?.locations.find((l) => l.id === locId) ?? null;
  const setLocation = (v: string) => { setLocId(v); remember.set('location', v); }, choose = (v: string) => { setChosen(v); remember.set('business', v); };
  const context = useMemo(() => (b ? { business: b, location, setLocation } : null), [b, location]);
  const running = b?.status === 'approved' || b?.status === 'suspended';
  const items = b ? NAV.filter((i) => b.can.includes(i.can) && (i.to === '/setup' ? !running : i.open ? running : true)) : [];
  const starting = path === '/start' || (mine.data && !id), phoneItems = items.length > 5 ? items.slice(0, 4) : items;
  const allow = (to: string, el: ReactNode) => (items.some((i) => i.to === to) ? el : <Navigate to={running ? '/today' : '/setup'} replace />);
  // WashOut's own team has no car wash to open, so they start at the admin pages.
  if (me?.admin && !['/start', '/account'].includes(path) && mine.data && !mine.data.businesses.length && !mine.data.invites.length) return <Navigate to="/admin" replace />;
  const switcher = (
    <div className="switchers">
      {(mine.data?.businesses.length ?? 0) > 1 ? <label className="switcher"><span>Business</span><select value={id} onChange={(e) => choose(e.target.value)}>{mine.data!.businesses.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><CaretUpDown size={16} aria-hidden /></label> : b && <p className="biz">{b.name}</p>}
      {b && b.locations.length > 1 && <label className="switcher"><span>Location</span><select value={location?.id ?? ''} onChange={(e) => setLocation(e.target.value)}><option value="">All locations</option>{b.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select><CaretUpDown size={16} aria-hidden /></label>}
    </div>
  );
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside><Link to="/" className="home"><Logo suffix /></Link>{!starting && switcher}{!starting && b && <button type="button" className="find" onClick={find}><MagnifyingGlass size={18} aria-hidden /><span>Search</span><kbd>{mac ? '⌘' : 'Ctrl'} K</kbd></button>}<nav aria-label="Main">{!starting && items.map((i, n) => <Fragment key={i.to}>{i.group && i.group !== items[n - 1]?.group && <p>{i.group}</p>}<Tab i={i} /></Fragment>)}{me?.admin && <NavLink to="/admin"><ShieldCheck size={24} aria-hidden /><span>WashOut admin</span></NavLink>}</nav></aside>
      <main id="main" tabIndex={-1}>
        <div className="phone-top"><Logo />{!starting && b && <IconButton icon={MagnifyingGlass} label="Search" onClick={find} />}{!starting && switcher}</div>
        {!online && <div className="offline" role="status"><WifiSlash size={20} weight="bold" aria-hidden /> You're offline. This may be out of date, and changes won't save.</div>}
        <div className="content">
          <Load q={mine}>{(m) => starting ? (path === '/account' ? <Account /> : <Start mine={m} onChoose={choose} />) : <><Invites invites={m.invites} /><Load q={q}>{() => context && (
            <BusinessContext value={context} key={context.business.id}><div className="enter" key={path}><Routes>
              <Route path="/setup" element={allow('/setup', <Setup />)} /><Route path="/today" element={allow('/today', <Today />)} /><Route path="/bookings" element={allow('/bookings', <Bookings />)} />
              <Route path="/services" element={allow('/services', <Services />)} /><Route path="/locations" element={allow('/locations', <Locations />)} /><Route path="/team" element={allow('/team', <Team />)} />
              <Route path="/reports" element={allow('/reports', <Reports />)} /><Route path="/customers" element={allow('/customers', <Customers />)} /><Route path="/payments" element={allow('/payments', <Payments />)} /><Route path="/business" element={allow('/business', <Details />)} /><Route path="/account" element={<Account />} />
              <Route path="*" element={<Navigate to={running ? '/today' : '/setup'} replace />} />
            </Routes></div></BusinessContext>)}</Load></>}</Load>
          {me?.admin && <p className="signed only-phone"><Link to="/admin">Open WashOut admin</Link></p>}
          {starting && (path === '/account' ? <p className="signed"><Link to="/start">Register or join a business</Link></p> : <SignOutLine />)}
        </div>
        <LegalLinks />
      </main>
      {!starting && b && <nav className="bottom" aria-label="Main">{phoneItems.map((i) => <Tab key={i.to} i={i} />)}{items.length > 5 && <button type="button" onClick={() => setMore(true)}><DotsThree size={24} weight="bold" aria-hidden /><span>More</span></button>}</nav>}
      {finding && b && <Command scope={b.id} look={inBusiness(b.id)} hint="Number plate, booking, customer or page" pages={items} onClose={() => setFinding(false)} />}
      {more && <Dialog title="More" onClose={() => setMore(false)}><nav className="more">{items.slice(4).map((i) => <Tab key={i.to} i={i} onClick={() => setMore(false)} />)}</nav></Dialog>}
    </div>
  );
}
function SignOutLine() { const { signOut, me } = useSession(); return <p className="signed">Signed in as {me?.fullName}. <Link to="/account">Your account</Link> <button type="button" className="link" onClick={() => { signOut().catch(() => {}); }}>Sign out</button></p>; }

function App() {
  const { stage, me, start } = useSession(), at = useLocation();
  if (at.pathname === '/terms') return <Terms />;
  if (at.pathname === '/privacy') return <Privacy />;
  if (stage === 'starting') return <div className="splash"><Logo light suffix /><Loader label="Opening WashOut" /></div>;
  if (stage === 'offline') return <div className="splash"><Empty icon={WifiSlash} title="Can't reach WashOut" action={<Button onClick={start}>Try again</Button>}>Check your connection. You're still signed in.</Empty></div>;
  if (stage === 'signedOut') {
    return <Routes><Route path="/sign-in" element={<SignIn />} /><Route path="/create-account" element={<CreateAccount />} /><Route path="/recover" element={<Recover />} /><Route path="*" element={<Navigate to="/sign-in" replace state={{ from: at.pathname + at.search }} />} /></Routes>;
  }
  if (!me?.fullName || !me.phone) return <FinishAccount />;
  if (me.admin && /^\/admin(\/|$)/.test(at.pathname)) return <Suspense fallback={<div className="splash"><Loader label="Opening admin" /></div>}><Admin /></Suspense>;
  const from = (at.state as { from?: string } | null)?.from;
  return at.pathname === '/sign-in' && from ? <Navigate to={from} replace /> : <Shell />;
}

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5000, networkMode: 'always', retry: (n, e) => n < 1 && e instanceof ApiError && (e.status === 0 || e.status >= 500) } } });
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><ToastProvider><BrowserRouter><SessionProvider><App /></SessionProvider></BrowserRouter></ToastProvider></QueryClientProvider></StrictMode>);
