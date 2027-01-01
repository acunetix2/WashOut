import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { get } from '../../api.ts';
import { Bars, Figures } from '../../chart.tsx';
import { cents, change, dayShort, kes, noon, plural } from '../../format.ts';
import type { AdminFinance } from '../../types.ts';
import { Load, Note, Tabs } from '../../ui.tsx';
import { useFilters, when } from './parts.tsx';

const PERIOD = [['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as [string, string][];
/** WashOut's own money. What customers pay goes straight to the car wash, so only the commission and plans are income. */
export function Finance() {
  const f = useFilters(), days = PERIOD.some(([d]) => d === f.value('days')) ? f.value('days') : '30', than = `the ${days} days before`;
  const q = useQuery({ queryKey: ['admin', 'finance', Number(days)], placeholderData: keepPreviousData, refetchInterval: 60_000, queryFn: () => get<AdminFinance>(`/admin/finance?days=${days}`) });
  return (
    <>
      <header className="page"><div><h1>Finance</h1><p>{q.data ? `${dayShort(noon(q.data.from))} – ${dayShort(noon(q.data.to))}` : "WashOut's own income"}</p></div><Tabs label="Period" value={days} onChange={(d) => f.change({ days: d === '30' ? null : d })} options={PERIOD} /></header>
      <Load q={q}>{(d) => { const { now: n, before: b } = d; return <div className={q.isPlaceholderData ? 'stale' : ''}>
        {d.payments === 'test' && <Note tone="warn">Payments are in test mode. None of this is real money.</Note>}{d.payments === 'off' && <Note tone="warn">Payments are not connected, so there is no income to show.</Note>}
        <Figures cells={[
          ["WashOut's income", cents(n.incomeCents), change(n.incomeCents, b.incomeCents, than)], ['Commission', cents(n.commissionCents), `From ${plural(n.payments, 'payment')}`],
          ['Monthly plans', kes(n.planKes), `${n.plansSold} sold${n.planFeeCents ? `, less ${cents(n.planFeeCents)} Paystack fees` : ''}`], ['Paid in the app', kes(n.paidKes), change(n.paidKes, b.paidKes, than) ?? 'Goes to the car washes'],
          ['Refunded', kes(n.refundedKes), plural(n.refunds, 'refund')], ['New customers', n.newCustomers, change(n.newCustomers, b.newCustomers, than)], ['App bookings', n.appBookings, change(n.appBookings, b.appBookings, than)],
        ]} />
        <Bars title="Income by day" days={d.days.map((x) => ({ date: x.date, count: Math.round(x.commissionCents + x.planCents) / 100, note: `Commission ${cents(x.commissionCents)}, plans ${cents(x.planCents)}` }))} say={(v) => cents(Math.round(v * 100))} one="Income" many="income" noteTitle="Made up of" />
        <div className="two">
          <section className="card pad"><h2>Top car washes</h2>{d.top.length ? <table><thead><tr><th>Car wash</th><th>Paid in the app</th><th>Commission</th></tr></thead><tbody>{d.top.map((t) => <tr key={t.id}><td><Link to={`/admin/businesses/${t.id}`}>{t.name}</Link></td><td>{kes(t.paidKes)}</td><td>{cents(t.commissionCents)}</td></tr>)}</tbody></table> : <p>No app payments in this period.</p>}</section>
          <section className="card pad"><h2>On a monthly plan</h2>{d.plans.length ? <ul className="events">{d.plans.map((p) => <li key={p.id}><div><Link to={`/admin/businesses/${p.id}`}>{p.name}</Link><small className="block">{p.plan === 'pro' ? 'Pro' : 'Growth'}</small></div><time dateTime={p.endsAt}>Ends {dayShort(p.endsAt)}</time></li>)}</ul> : <p>Every car wash is on Starter.</p>}</section>
          <section className="card pad"><h2>Refunds</h2>{d.refunds.length ? <ul className="events">{d.refunds.map((r) => <li key={r.reference}><div><Link to={`/admin/bookings?id=${r.bookingId}`}><b className="plate">{r.registration}</b></Link> {r.businessName}<small className="block">{r.problem ?? (r.status === 'refunding' ? 'On its way to the customer' : 'Sent')}{r.startedAt && ` · ${when(r.startedAt)}`}</small></div><span className="nowrap">{kes(r.amountKes)}</span></li>)}</ul> : <p>No refunds yet.</p>}</section>
        </div>
      </div>; }}</Load>
    </>
  );
}
