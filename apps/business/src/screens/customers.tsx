import { Star, Stamp } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { api, get } from '../api.ts';
import { useBusiness } from '../business.tsx';
import { dayShort, kes, plural } from '../format.ts';
import type { Review, Reviews as ReviewPage } from '../types.ts';
import { Button, Dialog, Empty, Field, Load, Note, Problem, Switch, Tabs, TextArea, useSave, useToast } from '../ui.tsx';
import { Pager } from './admin/parts.tsx';

export const Stars = ({ n }: { n: number }) => <span className="stars" role="img" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={18} weight={i <= n ? 'fill' : 'regular'} aria-hidden />)}</span>;
/** The score, and how many people gave each number of stars. */
export const Score = ({ of }: { of: ReviewPage }) => of.average === null ? null : (
  <section className="card pad score"><div><strong>{of.average.toFixed(1)}</strong><Stars n={Math.round(of.average)} /><small>{plural(of.total, 'review')}</small></div>
    <ul>{[5, 4, 3, 2, 1].map((s) => <li key={s}><span>{plural(s, 'star')}</span><i aria-hidden><b style={{ width: `${of.counts[s - 1]! / of.total * 100}%` }} /></i><span>{of.counts[s - 1]}</span></li>)}</ul></section>);
export const ReviewItem = ({ r, about, children }: { r: Review; about: ReactNode; children?: ReactNode }) => (
  <li className="review"><div className="top"><Stars n={r.stars} /><time dateTime={r.createdAt}>{dayShort(r.createdAt)}</time></div>
    <p><b>{r.name}</b> <small>{about}</small></p>{r.comment && <p className="keep">{r.comment}</p>}
    {r.reply && <div className="reply"><b>The car wash replied</b><p className="keep">{r.reply}</p></div>}{children}</li>);

const TABS = { reviews: 'Reviews', loyalty: 'Loyalty card' } as const;
export function Customers() {
  const [params, set] = useSearchParams(), tab = params.get('tab') === 'loyalty' ? 'loyalty' : 'reviews';
  return <>
    <header className="page"><div><h1>Customers</h1><p>{tab === 'reviews' ? 'What people say after a wash' : 'Give regular customers a free wash'}</p></div><Tabs label="Show" value={tab} onChange={(t) => set(t === 'reviews' ? {} : { tab: t }, { replace: true })} options={Object.entries(TABS) as [keyof typeof TABS, string][]} /></header>
    {tab === 'reviews' ? <Reviews /> : <Loyalty />}</>;
}

function Reviews() {
  const { business, location, can } = useBusiness(), cache = useQueryClient(), save = useSave(), toast = useToast(), [page, setPage] = useState(1), [open, setOpen] = useState<Review | null>(null), [text, setText] = useState('');
  const q = useQuery({ queryKey: ['reviews', business.id, location?.id, page], placeholderData: keepPreviousData, queryFn: () => get<ReviewPage>(`/business/${business.id}/reviews?page=${page}${location ? `&locationId=${location.id}` : ''}`) });
  const send = () => save.run(async () => { await api('PUT', `/business/reviews/${open!.id}/reply`, { reply: text }); await cache.invalidateQueries({ queryKey: ['reviews', business.id] }); setOpen(null); toast('Reply saved'); });
  return <>
    <Load q={q}>{(d) => d.total === 0 ? <Empty icon={Star} title="No reviews yet">Customers who book in the app can review a wash once they collect their vehicle.</Empty> : <div className={q.isPlaceholderData ? 'stale' : ''}>
      <Score of={d} /><ul className="list after">{d.items.map((r) => <ReviewItem key={r.id} r={r} about={`${r.reference}${business.locations.length > 1 ? ` · ${r.locationName}` : ''}`}>
        {can('setup') && <Button kind="text" small aria-label={`${r.reply ? 'Change reply' : 'Reply'} to ${r.name}`} onClick={() => { save.setError(null); setText(r.reply ?? ''); setOpen(r); }}>{r.reply ? 'Change reply' : 'Reply'}</Button>}</ReviewItem>)}</ul><Pager of={d} onPage={setPage} /></div>}</Load>
    {open && <Dialog title={`Reply to ${open.name}`} sub="Everyone who looks at your car wash can read this" onClose={() => setOpen(null)} footer={<><Problem>{save.message}</Problem><Button wide busy={save.busy} disabled={text.trim().length < 2} onClick={send}>Save reply</Button></>}>
      <Stars n={open.stars} />{open.comment && <p className="keep">{open.comment}</p>}<TextArea label="Your reply" hint="Don't include phone numbers or other private details." value={text} onText={setText} max={500} error={save.field('reply')} /></Dialog>}
  </>;
}

function Loyalty() {
  const { business: b, save: put, can } = useBusiness(), save = useSave(), toast = useToast(), owner = can('money');
  const [on, setOn] = useState(!!b.loyalty), [every, setEvery] = useState(String(b.loyalty?.every ?? 10)), [max, setMax] = useState(String(b.loyalty?.maxKes ?? ''));
  const send = () => save.run(async () => { await put('PUT', `/business/${b.id}/loyalty`, { loyalty: on ? { every: Number(every), maxKes: Number(max) } : null }); toast(on ? 'Loyalty card saved' : 'Loyalty card turned off'); });
  const n = Number(every), worth = Number(max), same = on === !!b.loyalty && (!on || (n === b.loyalty?.every && worth === b.loyalty?.maxKes));
  return (
    <div className="account">
      <section className="card pad"><h2>Loyalty card</h2>
        {!owner ? <><p>{b.loyalty ? `On. After ${b.loyalty.every} washes the next one is free, up to ${kes(b.loyalty.maxKes)}.` : 'Off.'}</p><p className="muted">Only the owner can change this.</p></> : <form className="stack" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <Switch label={`Give a free wash to regular customers: ${on ? 'on' : 'off'}`} on={on} onChange={setOn} />
          {on && <><Field label="Washes to earn a free one" inputMode="numeric" value={every} onText={(v) => setEvery(v.replace(/\D/g, ''))} maxLength={2} error={save.field('every')} hint="From 2 to 20" />
            <Field label="Most a free wash is worth" unit="KES" inputMode="numeric" value={max} onText={(v) => setMax(v.replace(/\D/g, ''))} maxLength={6} error={save.field('maxKes')} hint="If the customer picks something dearer, they pay the rest." />
            {n > 1 && worth > 0 && <div className="stamps" aria-hidden>{Array.from({ length: Math.min(n, 20) }, (_, i) => <i key={i}><Stamp size={18} weight="fill" /></i>)}<i className="free">Free</i></div>}</>}
          {!on && b.loyalty && <Note tone="warn">Customers can't use the stamps they have while this is off. If you turn it on again, everyone starts from zero.</Note>}
          {on && b.loyalty && n > b.loyalty.every && <Note tone="warn">Customers who already earned a free wash may need more stamps first.</Note>}
          <Problem>{save.message}</Problem><Button type="submit" busy={save.busy} disabled={same || (on && (!n || !worth))}>Save</Button></form>}
      </section>
      <section className="card pad"><h2>How it works</h2><ul className="dots"><li>Each finished wash booked in the app earns one stamp. Walk-ins don't count.</li><li>When the card is full, the customer can use the free wash on their next booking. WashOut counts for you.</li><li>You cover the cost of the free wash. WashOut takes no commission on it.</li></ul></section>
    </div>
  );
}
