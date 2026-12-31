import { CaretLeft, CaretRight, MagnifyingGlass } from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, get } from '../../api.ts';
import { dayShort, time } from '../../format.ts';
import { useSession } from '../../session.tsx';
import type { AdminAbility, AdminNote } from '../../types.ts';
import { Button, IconButton, Load, Problem, TextArea, useSave } from '../../ui.tsx';

export const when = (at: string) => `${dayShort(at)}, ${time(at)}`;
export const initial = (name: string | null) => (name?.match(/[\p{L}\d]/u)?.[0] ?? '#').toUpperCase();
export const useCan = () => { const { me } = useSession(); return (a: AdminAbility) => !!me?.adminCan.includes(a); };

/** Filters live in the address, so Back, reload and shared links keep them. Any new filter starts again from page 1. */
export function useFilters() {
  const [params, set] = useSearchParams();
  const change = (values: Record<string, string | null>, push = false) => set((p) => {
    if (!('page' in values) && !('id' in values)) p.delete('page');
    for (const [k, v] of Object.entries(values)) { if (v) p.set(k, v); else p.delete(k); }
    return p;
  }, { replace: !push });
  return { value: (k: string) => params.get(k) ?? '', page: Math.max(1, Number(params.get('page')) || 1), change };
}
export function Search({ label, value, onText }: { label: string; value: string; onText: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => { const t = setTimeout(() => { if (text.trim() !== value) onText(text.trim()); }, 300); return () => clearTimeout(t); });
  return <label className="search wide"><MagnifyingGlass size={20} aria-hidden /><input type="search" placeholder={label} aria-label={label} maxLength={80} value={text} onChange={(e) => setText(e.target.value)} /></label>;
}
export function Pager({ of: { page, pageSize, total, items }, onPage }: { of: { page: number; pageSize: number; total: number; items: unknown[] }; onPage: (page: number) => void }) {
  const from = (page - 1) * pageSize;
  if (total <= pageSize && page === 1) return null;
  return <div className="pager"><IconButton icon={CaretLeft} label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} /><span>{items.length ? `${from + 1} to ${from + items.length} of ${total}` : `${total} in total`}</span><IconButton icon={CaretRight} label="Next page" disabled={from + items.length >= total} onClick={() => onPage(page + 1)} /></div>;
}

/** Only the WashOut team can read these. */
export function Notes({ path }: { path: string }) {
  const key = ['admin', 'notes', path], q = useQuery({ queryKey: key, queryFn: () => get<{ items: AdminNote[] }>(`${path}/notes`) }), cache = useQueryClient(), save = useSave(), [body, setBody] = useState('');
  const add = () => save.run(async () => { cache.setQueryData(key, await api('POST', `${path}/notes`, { body })); setBody(''); });
  return (
    <section className="card pad after"><h2>Team notes</h2>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); add(); }}><TextArea label="New note" hint="Only the WashOut team can read this." value={body} onText={setBody} max={1000} error={save.field('body')} /><Problem>{save.message}</Problem>
        <Button type="submit" kind="outline" busy={save.busy} disabled={body.trim().length < 2}>Add note</Button></form>
      <Load q={q} rows={1}>{({ items }) => items.length > 0 && <ul className="events">{items.map((n) => <li key={n.id}><div><p className="keep">{n.body}</p><small>{n.by ?? 'Deleted account'}</small></div><time dateTime={n.at}>{when(n.at)}</time></li>)}</ul>}</Load></section>
  );
}
