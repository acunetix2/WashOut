import { Bank, CheckCircle, Receipt } from '@phosphor-icons/react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError, api, get } from '../api.ts';
import { useBusiness } from '../business.tsx';
import { cents, dayLong, dayShort, kes, phone as showPhone, time } from '../format.ts';
import { useSession } from '../session.tsx';
import type { BusinessPayments, Money, PayoutKind, PlanName, PlanOffer, PlanPayment } from '../types.ts';
import { Button, Choices, Dialog, Empty, Field, Load, Note, Problem, Select, Tabs, useSave, useToast } from '../ui.tsx';
import { Pager } from './admin/parts.tsx';
import { CodeForm } from './auth.tsx';

const TABS = { payments: 'Payments', payout: 'Payout details', plan: 'Your plan' } as const;
type Tab = keyof typeof TABS;
const DAY = 86_400_000;
const useMoney = () => {
  const { business } = useBusiness();
  // While a plan payment is on someone's phone, ask often.
  return useQuery({ queryKey: ['money', business.id], queryFn: () => get<Money>(`/business/${business.id}/money`), refetchInterval: (q) => (q.state.data?.plans.some((p) => p.status === 'waiting') ? 4000 : false) });
};

export function Payments() {
  const [params, setParams] = useSearchParams(), tab = (Object.keys(TABS) as Tab[]).find((t) => t === params.get('tab')) ?? 'payments', q = useMoney(), go = (t: Tab) => setParams(t === 'payments' ? {} : { tab: t }, { replace: true });
  return (
    <>
      <header className="page"><div><h1>Payments</h1><p>What customers paid in the app, and how you get it</p></div><Tabs label="Show" value={tab} onChange={go} options={Object.entries(TABS) as [Tab, string][]} /></header>
      <Load q={q}>{(m) => { const ending = m.planEndsAt && m.offers.length > 0 && Date.parse(m.planEndsAt) - Date.now() < 7 * DAY ? m.planEndsAt : null; return <>
        {!m.connected ? <Note>Paying in the app isn't open yet. You can carry on as usual.</Note> : m.test && <Note>Practice mode. No real money moves yet.</Note>}
        {m.connected && !m.payout && tab !== 'payout' && <Note tone="warn"><b>Tell us where to pay you</b><br />Customers can't pay you in the app until you add your payout details. <button type="button" className="link" onClick={() => go('payout')}>Add payout details</button></Note>}
        {m.plan && ending && tab !== 'plan' && <Note tone="warn"><b>Your {PLAN[m.plan.next ?? m.plan.plan]} plan ends on {dayLong(ending)}</b><br />After that you pay {m.commissionPercent}% on each wash paid in the app. <button type="button" className="link" onClick={() => go('plan')}>Renew</button></Note>}
        {tab === 'payments' ? <List /> : tab === 'payout' ? <Payout m={m} /> : <Plan m={m} />}
      </>; }}</Load>
    </>
  );
}

const STATE: Record<BusinessPayments['items'][number]['status'], [string, string]> = { paid: ['good', 'Paid'], refunding: ['wait', 'Being refunded'], refunded: ['plain', 'Refunded'] };
function List() {
  const { business } = useBusiness(), [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['payments', business.id, page], placeholderData: keepPreviousData, queryFn: () => get<BusinessPayments>(`/business/${business.id}/payments?page=${page}`) });
  return <Load q={q}>{(d) => <>
    <div className="tiles three">
      <div className="card hero"><p>Yours this month</p><strong>{cents(d.month.yoursCents)}</strong><small>After Paystack's fee and WashOut's commission</small></div>
      {([['Customers paid', kes(d.month.paidKes)], ["Paystack's fee", cents(d.month.feeCents)], ["WashOut's commission", cents(d.month.commissionCents)]] as const).map(([l, v]) => <div key={l} className="card tile"><p>{l}</p><strong>{v}</strong></div>)}
    </div>
    {d.total === 0 ? <Empty icon={Receipt} title="No payments yet">When a customer pays in the app, it shows here.</Empty> : <>
      <ul className={`list pays after${q.isPlaceholderData ? ' stale' : ''}`}>{d.items.map((p) => <li key={p.id}><div>
        <span className="v"><b>{p.registration}</b><small>{p.bookingReference} · {p.method === 'mpesa' ? 'M-Pesa' : 'Card'}</small></span>
        <small className="t">{dayShort(p.paidAt)}, {time(p.paidAt)}</small><span className={`chip ${STATE[p.status][0]}`}>{STATE[p.status][1]}</span>
        <span className="k">{p.status === 'paid' ? <><b>{cents(p.yoursCents)}</b><small>of {kes(p.amountKes)}</small></> : <b>{kes(p.amountKes)}</b>}</span>
      </div></li>)}</ul><Pager of={d} onPage={setPage} /></>}
  </>}</Load>;
}

const KINDS: Record<PayoutKind, [label: string, note: string]> = { till: ['M-Pesa till', 'Buy Goods number'], mpesa: ['M-Pesa phone', 'Straight to a phone number'], bank: ['Bank account', 'Any bank in Kenya'] };
function Payout({ m }: { m: Money }) {
  const { can } = useBusiness(), [open, setOpen] = useState(false), p = m.payout, owner = can('money');
  return (
    <div className="account">
      <section className="card pad"><h2>Where you're paid</h2>
        {p ? <ul className="ways"><li><Bank size={28} aria-hidden /><div><b>{p.bankName}</b><p>{p.kind === 'mpesa' ? p.accountNumber.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') : p.accountNumber}</p></div><span className="chip good">In use</span>{owner && <Button kind="text" small aria-label="Change payout details" onClick={() => setOpen(true)}>Change</Button>}</li></ul>
          : <><p>Add a till, an M-Pesa number or a bank account. Customers can then pay you in the app.</p>{owner ? <div className="row"><Button disabled={!m.connected} onClick={() => setOpen(true)}>Add payout details</Button></div> : <p className="muted">Only the owner can add these.</p>}</>}
      </section>
      <section className="card pad"><h2>How it works</h2><ul className="dots"><li>Paystack sends your money straight to you, usually within 2 working days. You don't need to withdraw it.</li><li>Paystack takes its fee from your part: about 1.5% for M-Pesa and 2.9% for Kenyan cards.</li><li>Changing these details needs a code sent to the owner's phone.</li></ul></section>
      {open && <PayoutDialog m={m} onClose={() => setOpen(false)} />}
    </div>
  );
}
function PayoutDialog({ m, onClose }: { m: Money; onClose: () => void }) {
  const { business } = useBusiness(), cache = useQueryClient(), save = useSave(), toast = useToast(), path = `/business/${business.id}`;
  const [v, set] = useState({ kind: m.payout?.kind ?? ('till' as PayoutKind), accountNumber: '', bankCode: m.payout?.kind === 'bank' ? m.payout.bankCode : '' }), [sent, setSent] = useState<{ phone: string; resendAfterSeconds: number } | null>(null);
  const banks = useQuery({ queryKey: ['banks', business.id], enabled: v.kind === 'bank', staleTime: Infinity, queryFn: () => get<{ items: { code: string; name: string }[] }>(`${path}/banks`).then((r) => r.items) });
  const send = () => api('POST', `${path}/payout/code`, v), name = v.kind === 'bank' ? banks.data?.find((b) => b.code === v.bankCode)?.name : KINDS[v.kind][0];
  if (sent) {
    return <Dialog key="code" title="Enter the code to confirm" onClose={onClose}>
      <Note><b>{name}</b><br />{v.accountNumber}</Note>
      <CodeForm to={showPhone(sent.phone)} wait={sent.resendAfterSeconds} action="Save payout details" onResend={send} onCode={async (code) => { cache.setQueryData(['money', business.id], await api('PUT', `${path}/payout`, { ...v, code })); onClose(); toast('Payout details saved'); }} />
      <Button kind="text" wide onClick={() => setSent(null)}>Change the details</Button></Dialog>;
  }
  return (
    <Dialog key="enter" title={m.payout ? 'Change payout details' : 'Add payout details'} sub="Check the number twice. Money sent to a wrong account may be lost" onClose={onClose}
      footer={<><Problem>{save.message}</Problem><Button wide busy={save.busy} disabled={!v.accountNumber.trim() || (v.kind === 'bank' && !v.bankCode)} onClick={() => save.run(async () => setSent(await send()))}>Send code</Button></>}>
      <Choices legend="How to pay you" value={v.kind} onChange={(kind) => { save.setError(null); set({ ...v, kind, accountNumber: '' }); }} options={(Object.keys(KINDS) as PayoutKind[]).map((k) => ({ value: k, label: KINDS[k][0], note: KINDS[k][1] }))} />
      {v.kind === 'bank' && <><Select label="Bank" value={v.bankCode} onText={(bankCode) => set({ ...v, bankCode })} error={save.field('bankCode')} disabled={!banks.data}><option value="">{banks.data ? 'Choose a bank' : 'Loading banks'}</option>{banks.data?.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</Select>
        {banks.error && <Problem>Couldn't load the banks. Close this and try again.</Problem>}</>}
      <Field label={v.kind === 'till' ? 'Till number' : v.kind === 'mpesa' ? 'M-Pesa number' : 'Account number'} inputMode="numeric" autoComplete="off" value={v.accountNumber} onText={(accountNumber) => set({ ...v, accountNumber })} maxLength={20} error={save.field('accountNumber')} />
    </Dialog>
  );
}

const PLAN: Record<PlanName, string> = { growth: 'Growth', pro: 'Pro' };
/** The monthly app income from which the second choice costs less than the first, rounded up to a figure people can use. */
const better = (extraKes: number, percentSaved: number) => (extraKes > 0 && percentSaved > 0 ? Math.ceil(extraKes / (percentSaved / 100) / 1000) * 1000 : null);
function Plan({ m }: { m: Money }) {
  const { can } = useBusiness(), [open, setOpen] = useState<PlanName | null>(null), owner = can('money'), now = m.plan, waiting = m.plans.find((p) => p.status === 'waiting'), last = m.plans[0];
  const growth = m.offers.find((o) => o.plan === 'growth'), buying = m.offers.find((o) => o.plan === open);
  const card = (o: PlanOffer) => {
    const mine = now?.plan === o.plan, percent = mine ? now.percent : o.percent, base = o.plan === 'pro' && growth ? growth : { priceKes: 0, percent: m.commissionPercent }, from = better(o.priceKes - base.priceKes, base.percent - o.percent);
    return <section key={o.plan} className={`card pad${mine ? ' on' : ''}`}><header><h2>{PLAN[o.plan]}</h2>{mine && <Yours />}</header>
      <p className="price"><strong>{kes(o.priceKes)}</strong> a month</p>
      <ul className="dots"><li>{percent ? `${percent}% of each wash paid in the app` : 'No commission on any wash'}</li>{from && <li>Costs less than {o.plan === 'pro' && growth ? 'Growth' : 'Starter'} once customers pay you more than {kes(from)} a month in the app</li>}<li>You pay each month yourself. Nothing is taken automatically</li></ul>
      {mine && <p><b>Paid until {dayLong(now.endsAt)}</b>{now.next && <><br />Then you move to {PLAN[now.next]}</>}</p>}
      {owner && !waiting && (o.open ? <div className="row"><Button kind={!mine && (o.plan === 'pro' ? now || !growth : !now) ? undefined : 'outline'} onClick={() => setOpen(o.plan)}>{mine ? 'Pay for the next month' : now ? `Move to ${PLAN[o.plan]}` : `Choose ${PLAN[o.plan]}`}</Button></div> : <p className="muted">{mine ? 'You can renew in the last 30 days.' : `You can change to this in the last 30 days of ${PLAN[now?.next ?? now!.plan]}.`}</p>)}
    </section>;
  };
  return (<>
    <div className="stack">
      {waiting && <Waiting p={waiting} />}
      {!waiting && last?.status === 'failed' && <Problem>{`Your last payment for the ${PLAN[last.plan]} plan didn't go through, so nothing changed.`}</Problem>}
      <div className="plans">
        <section className={`card pad${now ? '' : ' on'}`}><header><h2>Starter</h2>{!now && <Yours />}</header>
          <p className="price"><strong>Free</strong></p>
          <ul className="dots"><li>{m.commissionPercent}% of each wash paid in the app</li><li>Nothing to pay in a quiet month</li><li>No commission on walk-ins or washes paid at your car wash</li></ul>
          {now && <p className="muted">You go back to this when your paid months end.</p>}</section>
        {m.offers.map(card)}
      </div>
      <p className="muted">Paystack's own fee is separate and applies on every plan.{!owner && ' Only the owner can change the plan.'}</p>
      {m.plans.some((p) => p.status === 'paid') && <section className="card pad"><h2>Plan payments</h2><ul className="events">{m.plans.filter((p) => p.status === 'paid').map((p) => <li key={p.id}><div><b>{PLAN[p.plan]}, {kes(p.amountKes)}</b><small className="block">{dayShort(p.startsAt!)} to {dayShort(p.endsAt!)} · {p.reference}</small></div><time dateTime={p.paidAt!}>{dayShort(p.paidAt!)}</time></li>)}</ul></section>}
    </div>
    {buying && <PlanDialog o={buying} onClose={() => setOpen(null)} />}
  </>);
}
const Yours = () => <span className="chip good"><CheckCircle size={16} weight="fill" aria-hidden />Your plan</span>;
const Waiting = ({ p }: { p: PlanPayment }) => <Note>{p.method === 'mpesa' ? <><b>Check your phone</b><br />Enter your M-Pesa PIN{p.phone && ` on ${showPhone(p.phone)}`} to pay {kes(p.amountKes)}. This page updates by itself.</>
  : <><b>Finish your card payment</b><br />The card page opens in a new tab. This page updates by itself.<br /><a href={p.checkoutUrl ?? '#'} target="_blank" rel="noreferrer">Open the card page</a></>}</Note>;
function PlanDialog({ o, onClose }: { o: PlanOffer; onClose: () => void }) {
  const { business } = useBusiness(), { me } = useSession(), cache = useQueryClient(), save = useSave(), [method, setMethod] = useState<'mpesa' | 'card'>('mpesa'), [phone, setPhone] = useState(showPhone(me?.phone ?? '').replace(/^\+254/, '0'));
  const price = o.payKes, off = o.priceKes - price;
  const pay = async () => {
    try { cache.setQueryData(['money', business.id], await api('POST', `/business/${business.id}/plan`, { plan: o.plan, method, ...(method === 'mpesa' && { phone }), expectedKes: price })); onClose(); }
    catch (e) { if (e instanceof ApiError && e.code === 'PRICE_CHANGED') await cache.invalidateQueries({ queryKey: ['money', business.id] }); throw e; }
  };
  return (
    <Dialog title={`${PLAN[o.plan]} plan`} sub={`${kes(price)} for one month, ${o.startsAt ? `starting ${dayLong(o.startsAt)}` : 'starting as soon as you pay'}`} onClose={onClose} footer={<><Problem>{save.message}</Problem>
      <Button wide busy={save.busy} disabled={method === 'mpesa' && !phone.trim()} onClick={() => save.run(pay)}>Pay {kes(price)}</Button></>}>
      {off > 0 && <Note>{kes(o.priceKes)} less {kes(off)} for the days of Growth you haven't used.</Note>}
      <Choices legend="Pay with" value={method} onChange={setMethod} options={[{ value: 'mpesa', label: 'M-Pesa', note: 'Approve on your phone' }, { value: 'card', label: 'Card', note: "On Paystack's secure page" }]} />
      {method === 'mpesa' && <Field label="M-Pesa number" type="tel" value={phone} onText={setPhone} error={save.field('phone')} autoComplete="tel" />}
    </Dialog>
  );
}
