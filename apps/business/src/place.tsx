import { ArrowSquareOut, Crosshair, MapPin } from '@phosphor-icons/react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Suspense, lazy, useEffect, useId, useState } from 'react';
import { ApiError, get } from './api.ts';
import type { Place, Position } from './types.ts';
import { Button, Problem, useSave } from './ui.tsx';

const PinMap = lazy(() => import('./map.tsx'));
const IS_LINK = /https?:\/\//i;

/** Finds a car wash by name, road, Google Maps link or GPS, and lets the owner move the pin to the exact spot. */
export function PlacePicker({ at, onPick, onMove, error }: { at: Position | null; onPick: (p: Place) => void; onMove: (p: Position) => void; error?: string | null }) {
  const id = useId(), [text, setText] = useState(''), [q, setQ] = useState(''), [open, setOpen] = useState(false), [on, setOn] = useState(0), locate = useSave();
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), IS_LINK.test(text) ? 0 : 400); return () => clearTimeout(t); }, [text]);
  const find = useQuery({ queryKey: ['places', q], enabled: q.length > 2, staleTime: 300_000, retry: false, placeholderData: keepPreviousData, queryFn: () => get<{ exact: boolean; items: Place[] }>(`/places?${new URLSearchParams({ q })}`) });
  const ready = open && q.length > 2 && q === text.trim(), fresh = ready && !find.isPlaceholderData, items = ready && !find.error ? find.data?.items ?? [] : [], link = IS_LINK.test(q);
  const pick = (p: Place) => { onPick(p); setText(p.title); setOpen(false); };
  // A link or coordinates already say where it is, so there is nothing to choose.
  useEffect(() => { if (fresh && find.data?.exact && find.data.items[0]) pick(find.data.items[0]); }, [fresh, find.data]);
  const here = () => locate.run(async () => {
    const p = await new Promise<GeolocationPosition>((ok, no) => {
      if (!navigator.geolocation) return no(new ApiError(0, 'GPS', "This device can't share its location."));
      navigator.geolocation.getCurrentPosition(ok, () => no(new ApiError(0, 'GPS', "We couldn't get your location. Allow it in your browser, or search instead.")), { enableHighAccuracy: true, timeout: 15_000 });
    });
    const spot = { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) };
    onPick(await get<Place>(`/places/at?lat=${spot.lat}&lng=${spot.lng}`).catch(() => ({ ...spot, title: '', line: '', area: '', address: '' })));
  });
  const google = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(!link && text.trim() ? `${text.trim()}, Kenya` : 'car wash, Kenya')}`;
  return (
    <div className="finder">
      <div className={`field${error ? ' bad' : ''}`}><label htmlFor={id}>Find your car wash</label>
        <div className="box"><input id={id} role="combobox" aria-expanded={items.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-describedby={`${id}-hint`} aria-activedescendant={items[on] ? `${id}-${on}` : undefined} autoComplete="off" value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); setOn(0); }} onFocus={(e) => e.target.select()} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); if (items[on]) pick(items[on]); }
            else if (e.key === 'Escape') setOpen(false);
            else if (items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setOn((on + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); }
          }} />
          {items.length > 0 && !find.data?.exact && <ul className="found" role="listbox" id={`${id}-list`} aria-label="Places">{items.map((p, i) => <li key={`${p.lat} ${p.lng}`} id={`${id}-${i}`} role="option" aria-selected={i === on} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setOn(i)} onClick={() => pick(p)}>
            <MapPin size={20} aria-hidden /><div><b>{p.title}</b><small>{p.line}</small></div></li>)}<li className="from" role="presentation">Places from OpenStreetMap</li></ul>}
        </div>
        <p className="hint" id={`${id}-hint`}>A name, road or nearby landmark. You can also paste a Google Maps link.</p>
        <div role="status">
          {ready && find.isFetching && <p className="hint">Searching</p>}
          {fresh && !find.isFetching && find.data && !find.data.items.length && !find.error && <p className="hint"><b>{link ? "That link doesn't show a place." : 'Nothing found.'}</b> {link ? 'Copy it again from Share in Google Maps, or search by name.' : 'Try the road or a landmark nearby, or find it on Google Maps and paste the link here.'}</p>}
          {fresh && link && items.length > 0 && !find.data?.exact && <p className="hint">This link has no exact position. Choose the closest place, then move the pin.</p>}
        </div>
        {error && <p className="error">{error}</p>}
        <Problem>{locate.error?.message ?? (ready && find.error instanceof ApiError ? find.error.message : null)}</Problem>
      </div>
      <div className="row"><Button kind="outline" icon={Crosshair} busy={locate.busy} onClick={here}>I'm there now</Button><a className="btn outline" href={google} target="_blank" rel="noreferrer"><ArrowSquareOut size={20} aria-hidden />Search on Google Maps</a></div>
      <Suspense fallback={<div className="map" />}><PinMap at={at} onMove={onMove} /></Suspense>
      <p className="hint">{at ? <>Pin set. Drag it to your gate if it's not quite right. <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${at.lat},${at.lng}`}>Check it on Google Maps</a></> : 'Press the map to put the pin on your car wash.'}</p>
    </div>
  );
}
