import type { Booking, BusinessStatus, Role, Status } from './types.ts';

// Always Nairobi time, whatever the computer is set to.
const zone = { timeZone: 'Africa/Nairobi' } as const;
const fmt = (o: Intl.DateTimeFormatOptions, locale = 'en-GB') => { const f = new Intl.DateTimeFormat(locale, { ...zone, ...o }); return (v: string | Date) => f.format(new Date(v)); };
export const time = fmt({ hour: 'numeric', minute: '2-digit', hour12: true }, 'en-US');
export const dayLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
export const isoDate = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
export const today = () => isoDate(new Date());
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const noon = (date: string) => new Date(`${date}T12:00:00+03:00`);
export const kes = (n: number) => `KES ${n.toLocaleString('en-US')}`;
/** Shares and fees can have cents. Whole amounts are shown without them. */
export const cents = (n: number) => `KES ${(n / 100).toLocaleString('en-US', n % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})}`;
/** "12% more than the 7 days before". Says nothing when there is nothing to compare with. */
export const change = (now: number, was: number | undefined, than: string) => (!was ? null : now === was ? `Same as ${than}` : `${Math.abs(Math.round((now / was - 1) * 100))}% ${now > was ? 'more' : 'less'} than ${than}`);
export const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const phone = (p: string) => p.replace(/^\+254(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3');

export const ROLES: Record<Role, [string, string]> = {
  owner: ['Owner', 'Can do everything'],
  manager: ['Manager', 'Runs bookings, services, prices, locations and the floor team'],
  front_desk: ['Front desk', 'Handles bookings, walk-ins and customers'],
  supervisor: ['Supervisor', 'Handles bookings, walk-ins and bays'],
  wash_bay: ['Wash bay', 'Updates washes only. Cannot see customer contacts'],
};
export const BUSINESS_STATUS: Record<BusinessStatus, [tone: 'wait' | 'good' | 'bad', label: string]> = {
  draft: ['wait', 'Not sent for review'], submitted: ['wait', 'Being reviewed'], info_requested: ['wait', 'More information needed'], approved: ['good', 'Approved'], rejected: ['bad', 'Not approved'], suspended: ['bad', 'Suspended'], closed: ['bad', 'Closed'],
};
export const STATUS: Record<Status, { label: string; tone: 'wait' | 'progress' | 'good' | 'plain' | 'bad'; action: string }> = {
  pending_confirmation: { label: 'Needs confirmation', tone: 'wait', action: '' },
  confirmed: { label: 'Confirmed', tone: 'plain', action: 'Confirm booking' },
  vehicle_received: { label: 'Received', tone: 'progress', action: 'Receive vehicle' },
  waiting: { label: 'Waiting', tone: 'wait', action: 'Put in queue' },
  washing: { label: 'Washing', tone: 'progress', action: 'Start wash' },
  quality_inspection: { label: 'Inspection', tone: 'progress', action: 'Send to inspection' },
  completed: { label: 'Wash completed', tone: 'good', action: 'Finish wash' },
  ready_for_collection: { label: 'Ready', tone: 'good', action: 'Mark ready' },
  collected: { label: 'Collected', tone: 'plain', action: 'Mark collected' },
  cancelled: { label: 'Cancelled', tone: 'bad', action: 'Cancel booking' },
};
const MAIN: Partial<Record<Status, Status>> = {
  pending_confirmation: 'confirmed', confirmed: 'vehicle_received', vehicle_received: 'washing', waiting: 'washing',
  washing: 'completed', quality_inspection: 'completed', completed: 'ready_for_collection', ready_for_collection: 'collected',
};
const WASH_BAY: Status[] = ['waiting', 'washing', 'quality_inspection', 'completed'];
/** The server decides; this only avoids offering buttons it would refuse. */
export function actions(b: Booking, desk: boolean): { main?: Status; other: Status[]; cancel: boolean } {
  const next = desk ? b.next : b.next.filter((s) => WASH_BAY.includes(s));
  const main = next.find((s) => s === MAIN[b.status]);
  return { main, other: next.filter((s) => s !== main && s !== 'cancelled'), cancel: next.includes('cancelled') };
}
export const actionLabel = (from: Status, to: Status) => (from === 'quality_inspection' ? (to === 'washing' ? 'Wash again' : 'Pass inspection') : STATUS[to].action);
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
