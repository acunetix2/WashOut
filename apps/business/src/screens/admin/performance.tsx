import { useQuery } from '@tanstack/react-query';
import { get } from '../../api.ts';
import { Bars, BusyHours, Figures } from '../../chart.tsx';
import { cents, change, dayShort, kes } from '../../format.ts';
import type { AdminPerformance } from '../../types.ts';
import { Load } from '../../ui.tsx';

/** The last 30 days of one car wash, next to the 30 before. */
export function Performance({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'performance', id], queryFn: () => get<AdminPerformance>(`/admin/businesses/${id}/performance`) }), than = 'the 30 days before';
  return <Load q={q} rows={1}>{({ now: n, before: b, ...p }) => <section className="performance" aria-label="Last 30 days"><h2>Last 30 days</h2>
    <Figures cells={[
      ['Bookings', n.bookings, change(n.bookings, b.bookings, than)], ['Finished washes', n.finished, `Worth ${kes(n.washedKes)}`], ['Cancelled', n.cancelled, change(n.cancelled, b.cancelled, than)], ['Never received', n.missed, n.missed ? 'Booked, but not marked as arrived' : null],
      ['Rating', p.rating === null ? '–' : p.rating.toFixed(1), p.reviews ? `From ${p.reviews} review${p.reviews === 1 ? '' : 's'}` : 'No reviews yet'],
      ...(p.money ? [['Commission', cents(p.money.commissionCents), `On ${kes(p.money.paidKes)} paid in the app`]] as [string, string, string][] : []),
      ['Gets paid', p.payoutReady ? 'Ready' : 'Not set up', p.planEndsAt ? `${p.plan === 'pro' ? 'Pro' : 'Growth'} plan to ${dayShort(p.planEndsAt)}` : 'Starter plan'],
    ]} />
    {n.bookings > 0 && <div className="two"><Bars title="Bookings by day" days={p.days.map((d) => ({ date: d.date, count: d.bookings }))} one="booking" many="bookings" /><BusyHours cells={p.hours} /></div>}
  </section>}</Load>;
}
