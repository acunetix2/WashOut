import { Star } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, get } from '../../api.ts';
import { plural } from '../../format.ts';
import type { Review, Reviews as ReviewPage } from '../../types.ts';
import { Button, Dialog, Empty, Load, Problem, Tabs, TextArea, useSave, useToast } from '../../ui.tsx';
import { ReviewItem, Stars } from '../customers.tsx';
import { Pager, useFilters } from './parts.tsx';

type Show = 'all' | 'low' | 'hidden';
export function Reviews() {
  const f = useFilters(), show = (['low', 'hidden'].includes(f.value('show')) ? f.value('show') : 'all') as Show, cache = useQueryClient(), save = useSave(), toast = useToast(), [open, setOpen] = useState<Review | null>(null), [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['admin', 'reviews', show, f.page], placeholderData: keepPreviousData, queryFn: () => get<ReviewPage>(`/admin/reviews?show=${show}&page=${f.page}`) }), hiding = !open?.hiddenAt;
  const send = () => save.run(async () => { await api('POST', `/admin/reviews/${open!.id}/visibility`, { hidden: hiding, reason }); await cache.invalidateQueries({ queryKey: ['admin', 'reviews'] }); setOpen(null); toast(hiding ? 'Review hidden' : 'Review shown again'); });
  return <>
    <header className="page"><div><h1>Reviews</h1><p>{q.data ? plural(q.data.total, 'review') : 'What customers say about car washes'}</p></div></header>
    <div className="tools"><Tabs label="Show" value={show} onChange={(s) => f.change({ show: s === 'all' ? null : s })} options={[['all', 'All'], ['low', '1 and 2 stars'], ['hidden', 'Hidden']]} /></div>
    <Load q={q}>{(d) => d.items.length ? <div className={q.isPlaceholderData ? 'stale' : ''}><ul className="list">{d.items.map((r) => <ReviewItem key={r.id} r={r} about={<><Link to={`/admin/businesses/${r.businessId}`}>{r.businessName}</Link> · {r.reference}</>}>
      <Button kind="text" small aria-label={`${r.hiddenAt ? 'Show' : 'Hide'} the review by ${r.name}`} onClick={() => { save.setError(null); setReason(''); setOpen(r); }}>{r.hiddenAt ? 'Show again' : 'Hide'}</Button></ReviewItem>)}</ul><Pager of={d} onPage={(p) => f.change({ page: String(p) })} /></div> : <Empty icon={Star} title="None here">Reviews show up after customers collect their vehicles.</Empty>}</Load>
    {open && <Dialog title={hiding ? 'Hide this review?' : 'Show this review again?'} sub={hiding ? 'Nobody will see it, and its stars stop counting' : 'Everyone can read it, and its stars count again'} onClose={() => setOpen(null)} footer={<><Problem>{save.message}</Problem><Button wide kind={hiding ? 'danger' : 'primary'} busy={save.busy} disabled={reason.trim().length < 3} onClick={send}>{hiding ? 'Hide review' : 'Show review'}</Button></>}>
      <Stars n={open.stars} />{open.comment && <p className="keep">{open.comment}</p>}<TextArea label="Reason" hint={hiding ? 'Hide insults, private details and fakes. A low score alone is not a reason. This goes in the audit log.' : 'This goes in the audit log.'} value={reason} onText={setReason} max={300} error={save.field('reason')} /></Dialog>}
  </>;
}
