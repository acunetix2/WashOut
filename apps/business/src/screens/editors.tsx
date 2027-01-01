import { Camera, Crosshair, Drop, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api.ts';
import { useBusiness, useCategories } from '../business.tsx';
import { DAYS, WEEK, duration, kes, plural } from '../format.ts';
import type { Bay, Business, Hours, Location, Service } from '../types.ts';
import { Button, Choices, Dialog, Empty, Field, IconButton, Load, Problem, Select, Switch, TextArea, useSave, useToast } from '../ui.tsx';

const submit = (f: () => void) => (e: FormEvent) => { e.preventDefault(); f(); };
type Done = { onDone?: () => void; action?: string };

export function DetailsForm({ business, onSave, action = 'Save' }: { business?: Business; onSave: (body: object) => Promise<unknown>; action?: string }) {
  const save = useSave(), locked = business?.status === 'approved';
  const [v, set] = useState({ name: business?.name ?? '', contactName: business?.contactName ?? '', phone: business?.phone ?? '', email: business?.email ?? '', description: business?.description ?? '', registrationNumber: business?.registrationNumber ?? '' });
  const on = (k: keyof typeof v) => (x: string) => set({ ...v, [k]: x });
  return (
    <form noValidate className="grid2" onSubmit={submit(() => save.run(() => onSave({ ...v, email: v.email.trim() || null })))}>
      <Field label="Business name" value={v.name} onText={on('name')} maxLength={80} autoComplete="organization" disabled={locked} hint={locked ? 'Checked by WashOut. Contact us to change it.' : undefined} error={save.field('name')} />
      <Field label="Business registration number (optional)" value={v.registrationNumber} onText={on('registrationNumber')} maxLength={40} disabled={locked} hint={locked ? undefined : 'Helps WashOut check your business'} error={save.field('registrationNumber')} />
      <Field label="Contact person" value={v.contactName} onText={on('contactName')} maxLength={80} autoComplete="name" error={save.field('contactName')} />
      <Field label="Business phone" type="tel" value={v.phone} onText={on('phone')} autoComplete="tel" error={save.field('phone')} />
      <Field label="Business email (optional)" type="email" value={v.email} onText={on('email')} autoComplete="email" error={save.field('email')} />
      <div className="full"><TextArea label="About your car wash (optional)" max={500} value={v.description} onText={on('description')} error={save.field('description')} /></div>
      <div className="full"><Problem>{save.message}</Problem><Button type="submit" busy={save.busy}>{action}</Button></div>
    </form>
  );
}

/** Reads a position from "-1.29, 36.78" or from a full Google Maps link. */
export function readPosition(text: string): { lat: number; lng: number } | null {
  const t = decodeURIComponent(text.replace(/%(?![\da-f]{2})/gi, '%25'));
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) ?? /[?&](?:q|ll|query|destination)=(?:loc:)?\s*(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/.exec(t) ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) ?? /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(t);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

export function LocationForm({ loc, onDone, action = 'Save' }: { loc?: Location } & Done) {
  const { business, save: put } = useBusiness(), save = useSave(), locate = useSave();
  const [v, set] = useState({ name: loc?.name ?? '', area: loc?.area ?? '', address: loc?.address ?? '' });
  const [pin, setPin] = useState(loc ? `${loc.lat}, ${loc.lng}` : '');
  const at = readPosition(pin), on = (k: keyof typeof v) => (x: string) => set({ ...v, [k]: x });
  const here = () => locate.run(() => new Promise<void>((ok, no) => {
    if (!navigator.geolocation) return no(new ApiError(0, 'GPS', "This device can't share its location."));
    navigator.geolocation.getCurrentPosition((p) => { setPin(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`); ok(); },
      () => no(new ApiError(0, 'GPS', "We couldn't get your location. Allow it in your browser, or paste a Google Maps link.")), { enableHighAccuracy: true, timeout: 15_000 });
  }));
  return (
    <form noValidate className="grid2" onSubmit={submit(() => save.run(async () => {
      if (!at) throw new ApiError(400, 'INVALID_INPUT', '', { lat: 'Add the position of your car wash.' });
      const body = { ...v, ...at };
      if (loc) await put('PUT', `/business/locations/${loc.id}`, { ...rulesOf(loc), ...body });
      else await put('POST', `/business/${business.id}/locations`, body);
      onDone?.();
    }))}>
      <Field label="Location name" value={v.name} onText={on('name')} maxLength={80} hint="Customers see this, such as the branch name" error={save.field('name')} />
      <Field label="Area" value={v.area} onText={on('area')} maxLength={60} hint="Such as Kilimani" error={save.field('area')} />
      <div className="full"><Field label="Address" value={v.address} onText={on('address')} maxLength={160} autoComplete="street-address" hint="Road, building and nearest landmark" error={save.field('address')} /></div>
      <div className="full pin">
        <Field label="Position on the map" value={pin} onText={setPin} error={save.field('lat') ?? save.field('lng') ?? (pin.trim() && !at ? 'Paste the full Google Maps link, or the two numbers it shows when you press and hold the place.' : null)}
          hint={at ? <>Position set. <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${at.lat},${at.lng}`}>Check it on Google Maps</a></> : 'Paste a Google Maps link or coordinates'} />
        <Button kind="outline" icon={Crosshair} busy={locate.busy} onClick={here}>I'm there now</Button>
      </div>
      <div className="full"><Problem>{locate.error?.message ?? save.message}</Problem><Button type="submit" busy={save.busy}>{action}</Button></div>
    </form>
  );
}
const rulesOf = (l: Location) => ({ name: l.name, area: l.area, address: l.address, lat: l.lat, lng: l.lng, confirmationMode: l.confirmationMode, slotIntervalMinutes: l.slotIntervalMinutes,
  bookingWindowDays: l.bookingWindowDays, cancelCutoffMinutes: l.cancelCutoffMinutes, rescheduleCutoffMinutes: l.rescheduleCutoffMinutes, active: l.active });

export function HoursForm({ loc, onDone, action = 'Save hours' }: { loc: Location } & Done) {
  const { save: put } = useBusiness(), save = useSave(), toast = useToast();
  const [days, set] = useState<Record<number, Hours & { on: boolean }>>(() => Object.fromEntries(WEEK.map((d) => {
    const h = loc.hours.find((x) => x.weekday === d);
    return [d, { weekday: d, opens: h?.opens ?? '08:00', closes: h?.closes ?? '18:00', on: !!h }];
  })));
  const [bad, setBad] = useState<number | null>(null);
  const edit = (d: number, x: Partial<Hours & { on: boolean }>) => { setBad(null); set({ ...days, [d]: { ...days[d]!, ...x } }); };
  const first = WEEK.map((d) => days[d]!).find((d) => d.on);
  return (
    <form onSubmit={submit(() => save.run(async () => {
      const open = WEEK.map((d) => days[d]!).filter((d) => d.on);
      if (!open.length) throw new ApiError(400, 'NONE', 'Open on at least one day.');
      const wrong = open.find((d) => !d.opens || !d.closes || d.closes <= d.opens);
      if (wrong) { setBad(wrong.weekday); throw new ApiError(400, 'TIME', `${DAYS[wrong.weekday]}: closing time must be after opening time.`); }
      await put('PUT', `/business/locations/${loc.id}/hours`, { days: open.map(({ on: _, ...h }) => h) });
      toast('Opening hours saved'); onDone?.();
    }))}>
      <div className="hours">{WEEK.map((d) => {
        const h = days[d]!;
        return (
          <div key={d} className={bad === d ? 'bad' : ''}>
            <Switch label={DAYS[d]} on={h.on} onChange={(on) => edit(d, { on })} />
            {h.on ? <span className="times"><input type="time" required aria-label={`${DAYS[d]} opens`} value={h.opens} onChange={(e) => edit(d, { opens: e.target.value })} /><span>to</span><input type="time" required aria-label={`${DAYS[d]} closes`} value={h.closes} onChange={(e) => edit(d, { closes: e.target.value })} /></span> : <span className="closed">Closed</span>}
          </div>
        );
      })}</div>
      {first && <Button kind="text" onClick={() => set(Object.fromEntries(WEEK.map((d) => [d, { ...days[d]!, opens: first.opens, closes: first.closes }])))}>Use {DAYS[first.weekday]}'s times for every day</Button>}
      <Problem>{save.message}</Problem><div><Button type="submit" busy={save.busy}>{action}</Button></div>
    </form>
  );
}

export function BaysEditor({ loc }: { loc: Location }) {
  const { save: put } = useBusiness(), save = useSave(), toast = useToast(), [name, setName] = useState(''), [edit, setEdit] = useState<Bay | null>(null);
  const change = (b: Bay, x: Partial<Bay>) => save.run(async () => { await put('PUT', `/business/bays/${b.id}`, { name: b.name, active: b.active, ...x }); setEdit(null); toast('Bay saved'); });
  return (
    <div>
      <p className="sub">Each open bay takes one vehicle at a time. Bookings and walk-ins share them.</p>
      <ul className="rows">{loc.bays.map((b) => (
        <li key={b.id}>
          {edit?.id === b.id
            ? <form className="inline" onSubmit={submit(() => change(b, { name: edit.name }))}><Field label="Bay name" value={edit.name} onText={(n) => setEdit({ ...edit, name: n })} maxLength={30} autoFocus /><Button type="submit" small busy={save.busy}>Save</Button><Button kind="text" small onClick={() => setEdit(null)}>Cancel</Button></form>
            : <><b>{b.name}</b><IconButton icon={PencilSimple} label={`Rename ${b.name}`} onClick={() => setEdit(b)} /><Switch label={b.active ? 'Open' : 'Closed'} on={b.active} disabled={save.busy} onChange={(active) => change(b, { active })} /></>}
        </li>
      ))}</ul>
      <Problem>{save.error?.message}</Problem>
      <form className="inline" onSubmit={submit(() => save.run(async () => { await put('POST', `/business/locations/${loc.id}/bays`, { name }); setName(''); toast('Bay added'); }))}>
        <Field label="New bay" value={name} onText={setName} maxLength={30} placeholder={`Bay ${loc.bays.length + 1}`} /><Button type="submit" kind="outline" icon={Plus} busy={save.busy} disabled={!name.trim()}>Add bay</Button>
      </form>
    </div>
  );
}

/** Phone photos are often 5–10 MB. Shrinking here saves the person's data and also removes the hidden location. */
async function shrink(file: File): Promise<Blob> {
  const fail = () => new ApiError(400, 'BAD_PHOTO', 'Choose a JPG, PNG or WebP photo.');
  const bmp = await createImageBitmap(file).catch(() => { throw fail(); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(fail())), 'image/jpeg', 0.85));
}
const MAX_PHOTOS = 8;
/** The first photo is the cover. The rest show when a customer opens the car wash. */
export function PhotoPicker({ loc }: { loc: Location }) {
  const { save: put } = useBusiness(), save = useSave(), toast = useToast(), input = useRef<HTMLInputElement>(null), [going, setGoing] = useState<string | null>(null), [asking, setAsking] = useState<string | null>(null);
  const path = `/business/locations/${loc.id}/photos`, room = MAX_PHOTOS - loc.photos.length;
  const add = (files: File[]) => save.run(async () => {
    const chosen = files.slice(0, room);
    try { for (const [i, f] of chosen.entries()) { if (chosen.length > 1) setGoing(`Adding ${i + 1} of ${chosen.length}`); await put('POST', path, await shrink(f)); } } finally { setGoing(null); }
    toast(files.length > room ? `${plural(chosen.length, 'photo')} added. You can have ${MAX_PHOTOS}` : `${plural(chosen.length, 'photo')} added`);
  });
  return (
    <div className="photo">
      {loc.photos.length ? <ul className="shots">{loc.photos.map((p, i) => <li key={p.id}><img src={p.url} alt={`${loc.name}, photo ${i + 1}`} />
        <div>{i === 0 ? <span className="chip good">Cover</span> : <Button kind="text" small disabled={save.busy} aria-label={`Use photo ${i + 1} as the cover`} onClick={() => save.run(async () => { await put('POST', `${path}/${p.id}/cover`, {}); toast('Cover changed'); })}>Use as cover</Button>}
          {loc.photos.length > 1 && <IconButton icon={Trash} label={`Remove photo ${i + 1}`} disabled={save.busy} onClick={() => { save.setError(null); setAsking(p.id); }} />}</div></li>)}</ul>
        : <button type="button" className="drop-zone" onClick={() => input.current?.click()}><Camera size={40} weight="fill" aria-hidden /><span>Add photos of your car wash</span></button>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f); }} />
      <p className="hint">Up to {MAX_PHOTOS} clear, recent photos of your own place. Show the front, the bays and the waiting area.</p>
      {!asking && <Problem>{save.error?.message}</Problem>}
      {room > 0 ? <Button kind="outline" icon={Camera} busy={save.busy} onClick={() => input.current?.click()}>{going ?? (loc.photos.length ? 'Add more photos' : 'Choose photos')}</Button> : <p className="muted">You have {MAX_PHOTOS} photos. Remove one to add another.</p>}
      {asking && <Dialog title="Remove this photo?" onClose={() => setAsking(null)} footer={<><Problem>{save.error?.message}</Problem><Button wide kind="danger" busy={save.busy} onClick={() => save.run(async () => { await put('DELETE', `${path}/${asking}`, undefined); setAsking(null); toast('Photo removed'); })}>Remove photo</Button></>}><p>Customers won't see it any more.</p></Dialog>}
    </div>
  );
}

export function RulesForm({ loc }: { loc: Location }) {
  const { save: put } = useBusiness(), save = useSave(), toast = useToast(), [v, set] = useState(rulesOf(loc));
  const cutoffs = (now: number | null) => {
    const list: (number | null)[] = [null, 0, 30, 60, 120, 240, 720, 1440];
    return (list.includes(now) ? list : [...list, now]).map((m) => <option key={String(m)} value={String(m)}>{m === null ? 'Not allowed in the app' : m === 0 ? 'Until the start time' : `Up to ${duration(m)} before`}</option>);
  };
  const cut = (x: string) => (x === 'null' ? null : Number(x)), steps = [10, 15, 20, 30, 45, 60, 90, 120];
  return (
    <form className="grid2" onSubmit={submit(() => save.run(async () => { await put('PUT', `/business/locations/${loc.id}`, { ...rulesOf(loc), ...v }); toast('Booking rules saved'); }))}>
      <div className="full"><Choices legend="New app bookings" value={v.confirmationMode} onChange={(confirmationMode) => set({ ...v, confirmationMode })}
        options={[{ value: 'instant', label: 'Confirm at once', note: 'Any free time is booked right away' }, { value: 'manual', label: 'I confirm each one', note: 'The bay is held until you answer' }]} /></div>
      <Select label="Offer a start time every" value={v.slotIntervalMinutes} onText={(x) => set({ ...v, slotIntervalMinutes: Number(x) })}>{(steps.includes(v.slotIntervalMinutes) ? steps : [...steps, v.slotIntervalMinutes]).map((m) => <option key={m} value={m}>{duration(m)}</option>)}</Select>
      <Field label="Customers can book ahead" type="number" min={1} max={90} unit="days" value={v.bookingWindowDays || ''} onText={(x) => set({ ...v, bookingWindowDays: Number(x) })} error={save.field('bookingWindowDays')} />
      <Select label="Customers can cancel" value={String(v.cancelCutoffMinutes)} onText={(x) => set({ ...v, cancelCutoffMinutes: cut(x) })}>{cutoffs(v.cancelCutoffMinutes)}</Select>
      <Select label="Customers can change the time" value={String(v.rescheduleCutoffMinutes)} onText={(x) => set({ ...v, rescheduleCutoffMinutes: cut(x) })}>{cutoffs(v.rescheduleCutoffMinutes)}</Select>
      <div className="full"><Switch label={v.active ? 'Taking bookings and walk-ins' : 'Paused: hidden from customers'} on={v.active} onChange={(active) => set({ ...v, active })} /></div>
      <div className="full"><Problem>{save.message}</Problem><Button type="submit" busy={save.busy}>Save rules</Button></div>
    </form>
  );
}

const AMENITIES: [string, string][] = [['shop', 'Mini mart'], ['cafe', 'Café'], ['waiting', 'Waiting area'], ['wifi', 'Wi-Fi'], ['toilets', 'Toilets'], ['parts', 'Car accessories'], ['tyres', 'Tyre service']];
export function AmenitiesForm({ loc }: { loc: Location }) {
  const { save: put } = useBusiness(), save = useSave(), toast = useToast(), [on, set] = useState(loc.amenities);
  return <form className="stack" onSubmit={submit(() => save.run(async () => { await put('PUT', `/business/locations/${loc.id}`, { ...rulesOf(loc), amenities: on }); toast('Saved'); }))}>
    <p>Customers can search for these. Turn on only what you have at this location.</p>
    <div className="grid2">{AMENITIES.map(([k, label]) => <Switch key={k} label={label} on={on.includes(k)} onChange={(v) => set(v ? [...on, k] : on.filter((x) => x !== k))} />)}</div>
    <Problem>{save.message}</Problem><Button type="submit" busy={save.busy}>Save</Button></form>;
}

export const KINDS: [string, string, number][] = [['exterior', 'Exterior wash', 30], ['interior', 'Interior cleaning', 45], ['full', 'Full wash', 60], ['detailing', 'Detailing', 180], ['waxing', 'Waxing', 60], ['polishing', 'Polishing', 120], ['upholstery', 'Upholstery cleaning', 120], ['carpet', 'Carpet cleaning', 120], ['mats', 'Mat washing', 20], ['engine', 'Engine wash', 45], ['other', 'Other', 30]];

function ServiceForm({ service, onClose }: { service?: Service; onClose: () => void }) {
  const { business, save: put } = useBusiness(), categories = useCategories(), save = useSave(), toast = useToast();
  const [v, set] = useState({ kind: service?.kind ?? 'exterior', name: service?.name ?? 'Exterior wash', inclusions: service?.inclusions ?? '', durationMinutes: String(service?.durationMinutes ?? 30), active: service?.active ?? true });
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries((service?.prices ?? []).map((p) => [`${p.locationId}|${p.categoryId}`, String(p.priceKes)])));
  const [locId, setLoc] = useState(business.locations[0]!.id), many = business.locations.length > 1;
  const go = () => save.run(async () => {
    const list = Object.entries(prices).filter(([, p]) => p !== '').map(([k, p]) => { const [locationId, categoryId] = k.split('|'); return { locationId, categoryId, priceKes: Number(p) }; });
    if (!list.length) throw new ApiError(400, 'PRICE', 'Add a price for at least one vehicle type.');
    await put(service ? 'PUT' : 'POST', service ? `/business/services/${service.id}` : `/business/${business.id}/services`, { ...v, durationMinutes: Number(v.durationMinutes), prices: list });
    toast('Service saved'); onClose();
  });
  const priceError = Object.entries(save.error?.fields ?? {}).find(([k]) => k.startsWith('prices'))?.[1];
  return (
    <Dialog title={service ? 'Edit service' : 'Add service'} onClose={onClose} footer={<Button busy={save.busy} wide onClick={go}>Save service</Button>}>
      <form noValidate className="grid2" onSubmit={submit(go)}>
        <Select label="Type" value={v.kind} onText={(kind) => {
          const old = KINDS.find((k) => k[0] === v.kind)!, now = KINDS.find((k) => k[0] === kind)!;
          set({ ...v, kind, name: !v.name || v.name === old[1] ? (kind === 'other' ? '' : now[1]) : v.name, durationMinutes: v.durationMinutes === String(old[2]) ? String(now[2]) : v.durationMinutes });
        }}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>
        <Field label="Time in the bay" type="number" min={5} max={720} unit="minutes" value={v.durationMinutes} onText={(durationMinutes) => set({ ...v, durationMinutes })} error={save.field('durationMinutes')} />
        <div className="full"><Field label="Name customers see" value={v.name} maxLength={60} onText={(name) => set({ ...v, name })} error={save.field('name')} /></div>
        <div className="full"><Field label="What's included" value={v.inclusions} maxLength={200} hint="Such as body wash, tyre clean and rinse" onText={(inclusions) => set({ ...v, inclusions })} error={save.field('inclusions')} /></div>
        <fieldset className="full prices"><legend>Price by vehicle type</legend>
          {many && <Select label="Location" value={locId} onText={setLoc}>{business.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}
          <Load q={categories} rows={3}>{(list) => <>{list.map((c) => {
            const k = `${locId}|${c.id}`;
            return <label key={c.id}><span>{c.name}</span><span className="money"><i>KES</i><input inputMode="numeric" maxLength={7} value={prices[k] ?? ''} onChange={(e) => setPrices({ ...prices, [k]: e.target.value.replace(/\D/g, '') })} /></span></label>;
          })}</>}</Load>
          <p className="hint">Leave a price empty if you don't offer this for that vehicle type.</p>
        </fieldset>
        {service && <div className="full"><Switch label={v.active ? 'Offered to customers' : 'Not offered'} on={v.active} onChange={(active) => set({ ...v, active })} /></div>}
        <div className="full"><Problem>{priceError ?? save.message}</Problem></div><button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function ServicesEditor({ addKind = 'primary' }: { addKind?: 'primary' | 'outline' }) {
  const { business, can } = useBusiness(), [open, setOpen] = useState<Service | 'new' | null>(null), categories = useCategories();
  const edit = can('setup'), name = (id: string) => categories.data?.find((c) => c.id === id)?.name ?? '';
  const add = edit && business.locations.length > 0 && <Button kind={addKind} icon={Plus} onClick={() => setOpen('new')}>Add service</Button>;
  return (
    <div>
      {business.services.length ? <>
        <ul className="cards">{business.services.map((s) => {
          const all = s.prices.map((p) => p.priceKes).sort((a, b) => a - b), lo = all[0], hi = all.at(-1);
          return (
            <li key={s.id} className={`card service${s.active ? '' : ' off'}`}>
              <div className="top"><span className="disc small"><Drop size={20} weight="fill" aria-hidden /></span><div><h3>{s.name}</h3><p>{duration(s.durationMinutes)}{!s.active && ' · Not offered'}</p></div>{edit && <IconButton icon={PencilSimple} label={`Edit ${s.name}`} onClick={() => setOpen(s)} />}</div>
              <p className="inc">{s.inclusions}</p>
              <p className="price">{lo === undefined ? 'No prices yet' : lo === hi ? kes(lo) : `${kes(lo)} – ${hi!.toLocaleString('en-US')}`}</p>
              {all.length > 0 && <details><summary>{plural(all.length, 'price')}</summary><ul>{s.prices.map((p) => <li key={p.locationId + p.categoryId}><span>{name(p.categoryId)}{business.locations.length > 1 && ` · ${business.locations.find((l) => l.id === p.locationId)?.name}`}</span><b>{kes(p.priceKes)}</b></li>)}</ul></details>}
            </li>
          );
        })}</ul><div className="after">{add}</div>
      </> : <Empty icon={Drop} title="No services yet" action={add}>{business.locations.length ? 'Add what you offer, how long it takes and what it costs.' : 'Add a location first.'}</Empty>}
      {open && <ServiceForm service={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}
