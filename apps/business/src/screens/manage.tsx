import { ChartBar, MapPin, PaperPlaneTilt, Plus, UserPlus } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, get } from '../api.ts';
import { Bars, BusyHours } from '../chart.tsx';
import { useBusiness } from '../business.tsx';
import { BUSINESS_STATUS, ROLES, addDays, change, dayShort, duration, kes, noon, phone, plural, today } from '../format.ts';
import { useSession } from '../session.tsx';
import type { Location, Report, Role, Staff, Team as TeamData } from '../types.ts';
import { Button, Choices, Dialog, Empty, Field, Load, Note, Problem, Tabs, useSave, useToast } from '../ui.tsx';
import { AmenitiesForm, BaysEditor, DetailsForm, HoursForm, LocationForm, PhotoPicker, RulesForm, ServicesEditor } from './editors.tsx';

export const Services = () => <><header className="page"><div><h1>Services</h1><p>What customers can book, and what it costs</p></div></header><ServicesEditor /></>;

type Part = 'hours' | 'bays' | 'rules' | 'extras' | 'photo' | 'address';
export function Locations() {
  const { business } = useBusiness(), [id, setId] = useState(business.locations[0]?.id), [part, setPart] = useState<Part>('hours'), [adding, setAdding] = useState(false), toast = useToast();
  const loc: Location | undefined = business.locations.find((l) => l.id === id) ?? business.locations[0];
  const add = <Button kind={loc ? 'outline' : 'primary'} icon={Plus} onClick={() => setAdding(true)}>Add location</Button>;
  return (
    <>
      <header className="page"><div><h1>Locations</h1><p>Hours, bays and booking rules</p></div>{loc && add}</header>
      {!loc ? <Empty icon={MapPin} title="No location yet" action={add}>Add where customers bring their vehicles.</Empty> : <>
        {business.locations.length > 1 && <Tabs label="Location" value={loc.id} onChange={setId} options={business.locations.map((l) => [l.id, l.name])} />}
        <section className="card place">{loc.photoUrl ? <img src={loc.photoUrl} alt="" /> : <span className="noimg"><MapPin size={32} weight="fill" aria-hidden /></span>}<div><h2>{loc.name}</h2><p>{loc.address}, {loc.area}</p><p>{plural(loc.bays.filter((b) => b.active).length, 'open bay')}{!loc.active && ' · Paused'}</p></div></section>
        <Tabs label="Edit" value={part} onChange={setPart} options={[['hours', 'Hours'], ['bays', 'Bays'], ['rules', 'Booking rules'], ['extras', 'What you have'], ['photo', 'Photos'], ['address', 'Address']]} />
        <section className="card pad enter" key={loc.id + part}>
          {part === 'hours' && <HoursForm loc={loc} />}{part === 'bays' && <BaysEditor loc={loc} />}{part === 'rules' && <RulesForm loc={loc} />}{part === 'extras' && <AmenitiesForm loc={loc} />}{part === 'photo' && <PhotoPicker loc={loc} />}{part === 'address' && <LocationForm loc={loc} onDone={() => toast('Address saved')} />}
        </section></>}
      {adding && <Dialog title="Add location" sub="Then set its hours, photo and prices" onClose={() => setAdding(false)}><LocationForm action="Add location" onDone={() => { setAdding(false); toast('Location added'); }} /></Dialog>}
    </>
  );
}

const INVITE: Role[] = ['manager', 'front_desk', 'supervisor', 'wash_bay'];
export function Team() {
  const { business } = useBusiness(), cache = useQueryClient(), { me } = useSession(), save = useSave(), toast = useToast();
  const key = ['team', business.id], q = useQuery({ queryKey: key, queryFn: () => get<TeamData>(`/business/${business.id}/team`) });
  const [inviting, setInviting] = useState(false), [editing, setEditing] = useState<Staff | null>(null), [role, setRole] = useState<Role>('front_desk'), [num, setNum] = useState(''), [sure, setSure] = useState(false);
  const allowed = INVITE.filter((r) => business.role === 'owner' || r !== 'manager'), manage = (r: Role) => r !== 'owner' && (business.role === 'owner' || r !== 'manager');
  const run = (work: () => Promise<TeamData>, said: (t: TeamData) => string, then?: () => void) => save.run(async () => { const t = await work(); cache.setQueryData(key, t); toast(said(t)); then?.(); });
  const roles = (list: Role[]) => <Choices legend="Role" value={role} onChange={setRole} options={list.map((r) => ({ value: r, label: ROLES[r][0], note: ROLES[r][1] }))} />;
  return (
    <>
      <header className="page"><div><h1>Team</h1><p>Each person signs in with their own phone</p></div><Button icon={UserPlus} onClick={() => { setRole('front_desk'); setNum(''); save.setError(null); setInviting(true); }}>Invite person</Button></header>
      <Load q={q}>{(t) => <>
        <ul className="list people">{t.staff.map((s) => <li key={s.id}><div><span className="avatar" aria-hidden>{(s.name.match(/\p{L}/u)?.[0] ?? '#').toUpperCase()}</span><span className="v"><b>{s.name === s.phone ? phone(s.name) : s.name}{s.userId === me?.id && ' (you)'}</b><small>{s.phone && s.name !== s.phone && phone(s.phone)}</small></span><span className="chip plain">{ROLES[s.role][0]}</span>
          {manage(s.role) && s.userId !== me?.id && <Button kind="text" small aria-label={`Change ${s.name}`} onClick={() => { setRole(s.role); setSure(false); save.setError(null); setEditing(s); }}>Change</Button>}</div></li>)}</ul>
        {t.invites.length > 0 && <><h2 className="gap">Waiting to join</h2><ul className="list people">{t.invites.map((i) => <li key={i.id}><div><span className="avatar" aria-hidden><PaperPlaneTilt size={20} weight="fill" /></span><span className="v"><b>{phone(i.phone)}</b><small>They sign in with this number to accept</small></span><span className="chip wait">{ROLES[i.role][0]}</span>{manage(i.role) && <Button kind="text" small busy={save.busy} onClick={() => run(() => api('DELETE', `/business/invites/${i.id}`), () => 'Invite cancelled')}>Cancel invite</Button>}</div></li>)}</ul></>}
      </>}</Load>
      {!inviting && !editing && <Problem>{save.error?.message}</Problem>}
      {inviting && <Dialog title="Invite person" onClose={() => setInviting(false)} footer={<Button wide busy={save.busy} disabled={!num.trim()} onClick={() => run(() => api('POST', `/business/${business.id}/team`, { phone: num, role }), (t) => (t.smsSent ? 'Invite sent' : "Invite saved, but the message didn't send. Tell them to sign in with this number."), () => setInviting(false))}>Send invite</Button>}>
        <Field label="Phone number" type="tel" value={num} onText={setNum} autoFocus autoComplete="off" error={save.field('phone')} />{roles(allowed)}<Problem>{save.message}</Problem></Dialog>}
      {editing && <Dialog title={editing.name} onClose={() => setEditing(null)} footer={sure
        ? <div className="pair"><Button kind="outline" onClick={() => setSure(false)}>Keep</Button><Button kind="danger" busy={save.busy} onClick={() => run(() => api('PUT', `/business/${business.id}/team/${editing.id}`, { remove: true }), () => `${editing.name} removed`, () => setEditing(null))}>Remove</Button></div>
        : <Button wide busy={save.busy} disabled={role === editing.role} onClick={() => run(() => api('PUT', `/business/${business.id}/team/${editing.id}`, { role }), () => 'Role changed', () => setEditing(null))}>Save role</Button>}>
        {sure ? <p>{editing.name} will lose access to {business.name} right away. Their past work stays in the history.</p> : <>{roles(allowed)}<Button kind="text" className="red" onClick={() => setSure(true)}>Remove from team</Button></>}<Problem>{save.message}</Problem></Dialog>}
    </>
  );
}

const RANGES = { today: 1, week: 7, month: 30, quarter: 90 } as const, BEFORE = { today: 'yesterday', week: 'the 7 days before', month: 'the 30 days before', quarter: 'the 90 days before' } as const;
export function Reports() {
  const { business, location } = useBusiness(), [range, setRange] = useState<keyof typeof RANGES>('week'), to = today(), from = addDays(to, 1 - RANGES[range]);
  const ask = (from: string, to: string) => ({ queryKey: ['report', business.id, location?.id, from, to], placeholderData: keepPreviousData, queryFn: () => get<Report>(`/business/${business.id}/reports?from=${from}&to=${to}${location ? `&locationId=${location.id}` : ''}`) });
  const q = useQuery(ask(from, to)), before = useQuery(ask(addDays(from, -RANGES[range]), addDays(from, -1))), was = before.isPlaceholderData ? undefined : before.data, than = BEFORE[range];
  return (
    <>
      <header className="page"><div><h1>Reports</h1><p>{from === to ? dayShort(noon(to)) : `${dayShort(noon(from))} – ${dayShort(noon(to))}`}</p></div><Tabs label="Period" value={range} onChange={setRange} options={[['today', 'Today'], ['week', '7 days'], ['month', '30 days'], ['quarter', '90 days']]} /></header>
      <Load q={q}>{(r) => <div className={q.isPlaceholderData ? 'stale' : ''}>
        <dl className="pulse wide">{([['Value of finished washes', kes(r.valueKes), change(r.valueKes, was?.valueKes, than) ?? 'From your price list, not money received'], ['Finished washes', r.completed, change(r.completed, was?.completed, than)], ['Average sale', r.completed ? kes(Math.round(r.valueKes / r.completed)) : '–', was?.completed && r.completed ? change(r.valueKes / r.completed, was.valueKes / was.completed, than) : null],
          ['App bookings', r.appBookings, `${r.walkIns} walk-ins`], ['Cancelled', r.cancelled, change(r.cancelled, was?.cancelled, than)], ['Average wash', r.averageWashMinutes === null ? '–' : duration(r.averageWashMinutes), 'From start to finish'], ['Came back', `${r.returning} of ${r.customers}`, 'App customers, in this period']] as const).map(([l, v, n]) => <div key={l}><dt>{l}</dt><dd>{v}{n && <small>{n}</small>}</dd></div>)}</dl>
        {r.completed === 0 ? <Empty icon={ChartBar} title="No finished washes yet">They'll show up here once vehicles are washed.</Empty> : <div className="two">
          {r.days.length > 1 && <Bars title="Finished washes by day" days={r.days.map((d) => ({ date: d.date, count: d.completed, note: kes(d.valueKes) }))} one="wash" many="washes" noteTitle="Value" />}
          <BusyHours cells={r.hours} /><section className="card pad"><h2>Services</h2><table><thead><tr><th>Service</th><th>Washes</th><th>Value</th></tr></thead><tbody>{r.services.map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.count}</td><td>{kes(s.valueKes)}</td></tr>)}</tbody></table></section></div>}
      </div>}</Load>
    </>
  );
}
export function Details() {
  const { business: b, save, can } = useBusiness(), toast = useToast(), cache = useQueryClient(), [tone, label] = BUSINESS_STATUS[b.status];
  return (
    <>
      <header className="page"><div><h1>Business details</h1><p>{b.lastReviewedAt ? `Last reviewed ${dayShort(b.lastReviewedAt)}` : 'Not reviewed yet'}</p></div><span className={`chip ${tone}`}>{label}</span></header>
      <section className="card pad">{can('setup') ? <DetailsForm business={b} onSave={async (x) => { await save('PUT', `/business/${b.id}`, x); cache.invalidateQueries({ queryKey: ['mine'] }); toast('Details saved'); }} /> : <Note>Only the owner or a manager can change these.</Note>}</section>
    </>
  );
}
