import { useState } from 'react';
import { dayShort, noon, plural } from './format.ts';

export interface Day { date: string; count: number; note?: string }
/** One measure, one colour. Every bar can be reached by pointer or keyboard, and the table holds the same numbers. */
export function Bars({ title, days, one, many, noteTitle }: { title: string; days: Day[]; one: string; many: string; noteTitle?: string }) {
  const [on, setOn] = useState<number | null>(null), max = Math.max(1, ...days.map((d) => d.count)), step = max <= 4 ? 1 : Math.ceil(max / 4), top = Math.max(step, Math.ceil(max / step) * step);
  const every = Math.ceil(days.length / 7), at = on === null ? null : days[on]!, head = many[0]!.toUpperCase() + many.slice(1);
  return (
    <section className="card pad"><h2>{title}</h2>
      <div className="chart" onPointerLeave={() => setOn(null)}>
        <div className="grid" aria-hidden>{Array.from({ length: top / step + 1 }, (_, i) => <i key={i} style={{ bottom: `${(i * step * 100) / top}%` }}><span>{i * step}</span></i>)}</div>
        <div className="bars">{days.map((d, i) => <button type="button" key={d.date} aria-label={[`${dayShort(noon(d.date))}: ${plural(d.count, one, many)}`, d.note].filter(Boolean).join(', ')} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}><i style={{ height: `${(d.count * 100) / top}%` }} /></button>)}</div>
        {at && <div className="tip" style={{ left: `${Math.min(84, Math.max(16, ((on! + 0.5) * 100) / days.length))}%` }} aria-hidden><b>{plural(at.count, one, many)}</b><span>{dayShort(noon(at.date))}{at.note && <><br />{at.note}</>}</span></div>}
      </div>
      <div className="axis" aria-hidden>{days.map((d, i) => <span key={d.date}>{(days.length - 1 - i) % every === 0 ? (days.length <= 7 ? dayShort(noon(d.date)).slice(0, 3) : Number(d.date.slice(8))) : ''}</span>)}</div>
      <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>{head}</th>{noteTitle && <th>{noteTitle}</th>}</tr></thead><tbody>{days.map((d) => <tr key={d.date}><td>{dayShort(noon(d.date))}</td><td>{d.count}</td>{noteTitle && <td>{d.note}</td>}</tr>)}</tbody></table></details>
    </section>
  );
}
