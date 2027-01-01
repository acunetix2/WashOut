import { useState } from 'react';
import { DAYS, WEEK, dayShort, noon, plural } from './format.ts';

/** A strip of headline figures. */
export const Figures = ({ cells }: { cells: [label: string, value: string | number, note?: string | null][] }) => <dl className="pulse wide">{cells.map(([l, v, n]) => <div key={l}><dt>{l}</dt><dd>{typeof v === 'number' ? v.toLocaleString('en-US') : v}{n && <small>{n}</small>}</dd></div>)}</dl>;
/** Axis steps people can read: 1, 2, 5, 10, 20, 50 and so on. */
const stepFor = (max: number) => { const raw = Math.max(1, max / 4), ten = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].find((n) => n * ten >= raw)! * ten; };
const short = new Intl.NumberFormat('en-US', { notation: 'compact' });

export interface Day { date: string; count: number; note?: string }
/** One measure, one colour. Every bar can be reached by pointer or keyboard, and the table holds the same numbers. */
export function Bars({ title, days, one, many, noteTitle, say = (n) => plural(n, one, many) }: { title: string; days: Day[]; one: string; many: string; noteTitle?: string; say?: (n: number) => string }) {
  const [on, setOn] = useState<number | null>(null), max = Math.max(1, ...days.map((d) => d.count)), step = stepFor(max), top = Math.max(step, Math.ceil(max / step) * step);
  const every = Math.ceil(days.length / 7), at = on === null ? null : days[on]!, head = many[0]!.toUpperCase() + many.slice(1);
  return (
    <section className="card pad"><h2>{title}</h2>
      <div className="chart" onPointerLeave={() => setOn(null)}>
        <div className="grid" aria-hidden>{Array.from({ length: top / step + 1 }, (_, i) => <i key={i} style={{ bottom: `${(i * step * 100) / top}%` }}><span>{short.format(i * step)}</span></i>)}</div>
        <div className="bars">{days.map((d, i) => <button type="button" key={d.date} aria-label={[`${dayShort(noon(d.date))}: ${say(d.count)}`, d.note].filter(Boolean).join(', ')} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}><i style={{ height: `${(d.count * 100) / top}%` }} /></button>)}</div>
        {at && <div className="tip" style={{ left: `${Math.min(84, Math.max(16, ((on! + 0.5) * 100) / days.length))}%` }} aria-hidden><b>{say(at.count)}</b><span>{dayShort(noon(at.date))}{at.note && <><br />{at.note}</>}</span></div>}
      </div>
      <div className="axis" aria-hidden>{days.map((d, i) => <span key={d.date}>{(days.length - 1 - i) % every === 0 ? (days.length <= 7 ? dayShort(noon(d.date)).slice(0, 3) : Number(d.date.slice(8))) : ''}</span>)}</div>
      <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>{head}</th>{noteTitle && <th>{noteTitle}</th>}</tr></thead><tbody>{days.map((d) => <tr key={d.date}><td>{dayShort(noon(d.date))}</td><td>{d.count.toLocaleString('en-US')}</td>{noteTitle && <td>{d.note}</td>}</tr>)}</tbody></table></details>
    </section>
  );
}

const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
/** Darker means busier: one colour in five steps. The numbers are in the table underneath. */
export function BusyHours({ cells }: { cells: { weekday: number; hour: number; count: number }[] }) {
  const [on, setOn] = useState<{ d: number; h: number } | null>(null);
  if (!cells.length) return null;
  const max = Math.max(...cells.map((c) => c.count)), first = Math.min(...cells.map((c) => c.hour)), last = Math.max(...cells.map((c) => c.hour)), hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const of = (d: number, h: number) => cells.find((c) => c.weekday === d && c.hour === h)?.count ?? 0, top = cells.find((c) => c.count === max)!, say = on ?? { d: top.weekday, h: top.hour };
  return (
    <section className="card pad"><h2>Busy hours</h2><p className="muted">{on ? '' : 'Busiest: '}<b>{DAYS[say.d]}, {hour(say.h)}</b>, {plural(of(say.d, say.h), 'vehicle')}</p>
      <div className="heat" style={{ gridTemplateColumns: `36px repeat(${hours.length}, minmax(0, 1fr))` }} aria-hidden onPointerLeave={() => setOn(null)}>
        {WEEK.map((d) => [<span key={d}>{DAYS[d]!.slice(0, 3)}</span>, ...hours.map((h) => { const n = of(d, h); return <i key={`${d}-${h}`} data-step={n ? Math.ceil((n / max) * 5) : 0} className={say.d === d && say.h === h ? 'on' : ''} onPointerEnter={() => setOn({ d, h })} />; })])}
        <span />{hours.map((h, i) => <span key={h} className="h">{i % Math.ceil(hours.length / 6) === 0 ? hour(h) : ''}</span>)}
      </div>
      <p className="scale" aria-hidden>Quiet{[0, 1, 2, 3, 4, 5].map((n) => <i key={n} data-step={n} />)}Busy</p>
      <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Hour</th><th>Vehicles</th></tr></thead><tbody>{WEEK.flatMap((d) => cells.filter((c) => c.weekday === d).sort((a, b) => a.hour - b.hour).map((c) => <tr key={`${d}-${c.hour}`}><td>{DAYS[d]}</td><td>{hour(c.hour)}</td><td>{c.count}</td></tr>))}</tbody></table></details>
    </section>
  );
}
