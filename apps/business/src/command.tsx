import { ArrowElbowDownLeft, MagnifyingGlass, type Icon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { get } from './api.ts';
import { BUSINESS_STATUS, dayShort, phone, time } from './format.ts';
import type { AdminFound, Booking } from './types.ts';
import { Chip } from './ui.tsx';

export const mac = /Mac|iPhone|iPad/.test(navigator.platform);
/** Ctrl K, or Command K on a Mac, from anywhere. */
export function useShortcut(run: () => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((mac ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) run(); } };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, [run]);
}

export interface Found { to: string; view: ReactNode }
export const inBusiness = (id: string) => async (word: string): Promise<Found[]> => (await get<{ items: Booking[] }>(`/business/${id}/find?q=${encodeURIComponent(word)}`)).items.map((b) => ({ to: `/bookings?booking=${b.id}`, view: <><b className="plate">{b.registration}</b><span>{b.customerName ?? b.vehicleLabel}<small>{b.reference} · {dayShort(b.startsAt)}, {time(b.startsAt)}</small></span><Chip status={b.status} /></> }));
export const everywhere = async (word: string): Promise<Found[]> => {
  const r = await get<AdminFound>(`/admin/find?q=${encodeURIComponent(word)}`);
  return [...r.businesses.map((b) => ({ to: `/admin/businesses/${b.id}`, view: <><span>{b.name}<small>{['Car wash', b.area].filter(Boolean).join(' · ')}</small></span><span className={`chip ${BUSINESS_STATUS[b.status][0]}`}>{BUSINESS_STATUS[b.status][1]}</span></> })),
    ...r.bookings.map((b) => ({ to: `/admin/bookings?id=${b.id}`, view: <><b className="plate">{b.registration}</b><span>{b.businessName}<small>{b.reference} · {dayShort(b.startsAt)}, {time(b.startsAt)}</small></span><Chip status={b.status} /></> })),
    ...r.customers.map((c) => ({ to: `/admin/customers/${c.id}`, view: <span>{c.name ?? 'No name given'}<small>{['Customer', c.phone && phone(c.phone)].filter(Boolean).join(' · ')}</small></span> }))];
};

/** Finds any record and jumps to any page without touching the mouse. */
export function Command({ scope, look, hint, pages, onClose }: { scope: string; look: (word: string) => Promise<Found[]>; hint: string; pages: { to: string; label: string; icon: Icon }[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), go = useNavigate(), [text, setText] = useState(''), [word, setWord] = useState(''), [at, setAt] = useState(0);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  useEffect(() => { const t = setTimeout(() => setWord(text.trim()), 200); return () => clearTimeout(t); }, [text]);
  const q = useQuery({ queryKey: ['find', scope, word], enabled: word.length >= 2, queryFn: () => look(word) });
  const found = text.trim().length >= 2 && word === text.trim() ? q.data ?? [] : [], places = pages.filter((p) => p.label.toLowerCase().includes(text.trim().toLowerCase()));
  const items = [...places.map((p) => ({ key: p.to, to: p.to, view: <><p.icon size={18} aria-hidden /><span>{p.label}</span></> })),
    ...found.map((x) => ({ key: x.to, ...x }))];
  const on = Math.min(at, items.length - 1), pick = (to: string) => { onClose(); go(to); };
  useEffect(() => { document.getElementById(`${id}-${on}`)?.scrollIntoView({ block: 'nearest' }); }, [on, id]);
  return (
    <dialog ref={ref} className="command" aria-label="Search" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet"><label className="command-box"><MagnifyingGlass size={20} aria-hidden /><input autoFocus role="combobox" aria-expanded aria-controls={`${id}-list`} aria-activedescendant={on >= 0 ? `${id}-${on}` : undefined} aria-label="Search" placeholder={hint} value={text} maxLength={60} onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((on + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length)); } else if (e.key === 'Enter' && items[on]) { e.preventDefault(); pick(items[on].to); } }} /></label>
        <ul id={`${id}-list`} role="listbox" aria-label="Results">{items.map((x, i) => <li key={x.key} id={`${id}-${i}`} role="option" aria-selected={i === on} onPointerMove={() => setAt(i)} onClick={() => pick(x.to)}>{x.view}{i === on && <ArrowElbowDownLeft size={16} className="enter-key" aria-hidden />}</li>)}</ul>
        {!items.length && <p className="command-none" role="status">{q.isFetching || word !== text.trim() ? 'Searching' : q.error ? "Couldn't search. Check your connection." : 'Nothing found'}</p>}
      </div>
    </dialog>
  );
}
