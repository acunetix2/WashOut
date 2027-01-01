import { useEffect, useState } from 'react';
import { STATUS, time, today } from './format.ts';
import type { Booking, Location } from './types.ts';

const HOUR = 3_600_000, LOOK = { plain: 'Booked', wait: 'Waiting', progress: 'At the car wash', good: 'Done', gone: 'Collected' } as const;
const hourLabel = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;
/** The current time, moving once a minute. */
export function useNow() {
  const [now, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), 60_000); return () => clearInterval(t); }, []);
  return now;
}

/** Every bay across today, so free time and clashes can be seen at a glance. The same bookings are in the lists below, for phones and screen readers. */
export function BayTimeline({ locations, bookings, onOpen }: { locations: Location[]; bookings: Booking[]; onOpen: (id: string) => void }) {
  const now = useNow(), day = Date.parse(`${today()}T00:00:00+03:00`), weekday = new Date(`${today()}T12:00:00Z`).getUTCDay();
  const shown = bookings.filter((b) => b.status !== 'cancelled' && Date.parse(b.endsAt) > day), hours = locations.flatMap((l) => l.hours.filter((h) => h.weekday === weekday));
  const at = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60, hourOf = (iso: string) => (Date.parse(iso) - day) / HOUR;
  const first = Math.max(0, Math.floor(Math.min(...(hours.length ? hours.map((h) => at(h.opens)) : [8]), ...shown.map((b) => hourOf(b.startsAt))))), last = Math.min(24, Math.ceil(Math.max(...(hours.length ? hours.map((h) => at(h.closes)) : [18]), ...shown.map((b) => hourOf(b.endsAt)))));
  const span = Math.max(1, last - first), pct = (h: number) => ((Math.min(last, Math.max(first, h)) - first) / span) * 100, here = (now - day) / HOUR, step = span > 12 ? 2 : 1;
  const bays = locations.flatMap((l) => l.bays.filter((b) => b.active || shown.some((k) => k.bayId === b.id)).map((b) => ({ ...b, place: l.name })));
  const marks = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => first + i * step);
  return (
    <section className="bays" aria-label="Bays today"><div className="bays-head"><h2>Bays</h2><ul>{(['plain', 'wait', 'progress', 'good', 'gone'] as const).map((k) => <li key={k}><i className={k} />{LOOK[k]}</li>)}</ul></div>
      <div className="bays-scroll"><div className="bays-grid">
        <div className="bays-hours" aria-hidden>{marks.map((h) => h < last && <span key={h} style={{ left: `${pct(h)}%` }}>{hourLabel(h)}</span>)}</div>
        {bays.map((bay) => <div className="bay" key={bay.id}><b>{bay.name}{locations.length > 1 && <small>{bay.place}</small>}</b><div className="lane">
          {marks.map((h) => <i key={h} className="mark" style={{ left: `${pct(h)}%` }} aria-hidden />)}
          {shown.filter((b) => b.bayId === bay.id).map((b) => { const a = pct(hourOf(b.startsAt)), z = pct(hourOf(b.endsAt)), text = `${b.registration}, ${b.services.map((s) => s.name).join(' + ')}, ${time(b.startsAt)} to ${time(b.endsAt)}, ${STATUS[b.status].label}`;
            return <button key={b.id} type="button" className={`slot ${b.status === 'collected' ? 'gone' : STATUS[b.status].tone}`} style={{ left: `${a}%`, width: `${Math.max(.6, z - a)}%` }} title={text} aria-label={`Bay view: ${text}`} onClick={() => onOpen(b.id)}><b>{b.registration}</b><span>{b.services[0]?.name}</span></button>; })}
        </div></div>)}
        {here >= first && here <= last && <div className="now" aria-hidden><i style={{ left: `${pct(here)}%` }} /></div>}
      </div></div>
    </section>
  );
}
