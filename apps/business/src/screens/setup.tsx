import { Check, ClipboardText, Handshake, Hourglass, Storefront, XCircle } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api.ts';
import { useBusiness } from '../business.tsx';
import { ROLES } from '../format.ts';
import type { Business, Mine } from '../types.ts';
import { Button, Dialog, Empty, Note, Problem, useSave, useToast } from '../ui.tsx';
import { BaysEditor, DetailsForm, HoursForm, LocationForm, PhotoPicker, ServicesEditor } from './editors.tsx';

export function Invites({ invites }: { invites: Mine['invites'] }) {
  const cache = useQueryClient(), save = useSave(), toast = useToast();
  const answer = (id: string, accept: boolean) => save.run(async () => {
    await api('POST', `/business/invites/${id}/answer`, { accept });
    await cache.invalidateQueries({ queryKey: ['mine'] }); toast(accept ? "You're on the team" : 'Invite declined');
  });
  return <>{invites.map((i) => (
    <section key={i.id} className="card invite"><span className="disc small"><Handshake size={20} weight="fill" aria-hidden /></span>
      <div><h3>{i.name} invited you</h3><p>{ROLES[i.role][0]}: {ROLES[i.role][1].toLowerCase()}</p></div>
      <div className="pair"><Button small busy={save.busy} onClick={() => answer(i.id, true)}>Join</Button><Button small kind="outline" disabled={save.busy} onClick={() => answer(i.id, false)}>Decline</Button></div><Problem>{save.error?.message}</Problem>
    </section>
  ))}</>;
}

/** First visit: join a team you were invited to, or register a business. */
export function Start({ mine, onChoose }: { mine: Mine; onChoose: (id: string) => void }) {
  const cache = useQueryClient(), nav = useNavigate(), [form, setForm] = useState(false);
  const create = async (body: object) => {
    const b = await api<Business>('POST', '/business', body);
    cache.setQueryData(['business', b.id], b); await cache.invalidateQueries({ queryKey: ['mine'] }); onChoose(b.id); nav('/setup');
  };
  return (
    <div className="narrow">
      <Invites invites={mine.invites} />
      {form || mine.businesses.length > 0 ? <><h1>Register your business</h1><p className="sub">Next you'll add your location, hours, bays, photos and services. You can stop and carry on later.</p><div className="card pad"><DetailsForm onSave={create} action="Continue" /></div></>
        : <Empty icon={Storefront} title="Put your car wash on WashOut" action={<Button onClick={() => setForm(true)}>Register your business</Button>}>Customers can find you in the app and book a wash. WashOut checks every business first.</Empty>}
    </div>
  );
}

const STEPS = [['details', 'Business details'], ['location', 'Location'], ['hours', 'Opening hours'], ['bays', 'Wash bays'], ['photo', 'Photos'], ['services', 'Services and prices'], ['review', 'Review and send']] as const;
type StepId = (typeof STEPS)[number][0];
export function Setup() {
  const { business: b, save: put, can } = useBusiness(), save = useSave(), cache = useQueryClient(), [sent, setSent] = useState(false);
  // Hours, bays and photo need a location to belong to.
  const done = (s: StepId) => (s === 'details' ? true : s === 'review' ? false : b.locations.length === 0 && s !== 'services' ? false : !b.missing.includes(s));
  const [step, setStep] = useState<StepId>(() => STEPS.find(([s]) => !done(s))![0]);
  const loc = b.locations[0], i = STEPS.findIndex(([s]) => s === step), next = () => setStep(STEPS[i + 1]![0]);
  const left = STEPS.filter(([s]) => s !== 'review' && !done(s));

  if (b.status === 'submitted') {
    return <div className="narrow"><Empty icon={Hourglass} title={`${b.name} is being reviewed`}>We'll check your details and tell you here. Customers can't see your car wash until it's approved. You can still change your services, hours and photo.</Empty>{sent && <Dialog title="Sent for review" onClose={() => setSent(false)} footer={<Button wide onClick={() => setSent(false)}>Done</Button>}><p>You're all set. While you wait, you can invite your team.</p></Dialog>}</div>;
  }
  if (b.status === 'suspended') return <div className="narrow"><Empty icon={XCircle} title={`${b.name} is suspended`}>{b.reviewNote ?? 'Please contact WashOut.'}</Empty></div>;
  if (!can('setup')) return <div className="narrow"><Empty icon={Hourglass} title={`${b.name} isn't open yet`}>The owner is still setting up. You'll see bookings here once WashOut approves the business.</Empty></div>;
  return (
    <div className="setup">
      <nav aria-label="Setup steps"><ol>{STEPS.map(([s, label], n) => {
        const locked = !loc && ['hours', 'bays', 'photo', 'services'].includes(s);
        return <li key={s}><button type="button" aria-current={s === step ? 'step' : undefined} disabled={locked} onClick={() => setStep(s)}><i className={done(s) ? 'done' : ''}>{done(s) ? <Check size={16} weight="bold" aria-label="Done" /> : n + 1}</i>{label}</button></li>;
      })}</ol></nav>
      <section key={step} className="enter">
        {b.reviewNote && ['info_requested', 'rejected'].includes(b.status) && <Note tone="warn"><b>{b.status === 'rejected' ? 'WashOut did not approve this yet' : 'WashOut needs something more'}</b><br />{b.reviewNote}</Note>}
        <p className="count">Step {i + 1} of {STEPS.length}</p><h1>{STEPS[i]![1]}</h1>
        <div className="card pad">
          {step === 'details' && <DetailsForm business={b} action="Save and continue" onSave={async (x) => { await put('PUT', `/business/${b.id}`, x); cache.invalidateQueries({ queryKey: ['mine'] }); next(); }} />}
          {step === 'location' && <LocationForm loc={loc} action="Save and continue" onDone={next} />}
          {step === 'hours' && loc && <HoursForm loc={loc} action="Save and continue" onDone={next} />}
          {step === 'bays' && loc && <><BaysEditor loc={loc} /><Button disabled={!done('bays')} onClick={next}>Continue</Button></>}
          {step === 'photo' && loc && <><PhotoPicker loc={loc} /><Button disabled={!done('photo')} onClick={next}>Continue</Button></>}
          {step === 'services' && <><ServicesEditor addKind={done('services') ? 'outline' : 'primary'} />{done('services') && <Button onClick={next}>Continue</Button>}</>}
          {step === 'review' && (left.length
            ? <Empty icon={ClipboardText} title="Almost there" action={<Button onClick={() => setStep(left[0]![0])}>Finish {left[0]![1].toLowerCase()}</Button>}>Still to do: {left.map(([, l]) => l.toLowerCase()).join(', ')}.</Empty>
            : <><dl className="facts"><dt>Business</dt><dd>{b.name}</dd><dt>Location</dt><dd>{loc!.name}, {loc!.area}</dd><dt>Open</dt><dd>{loc!.hours.length} days a week</dd><dt>Bays</dt><dd>{loc!.bays.filter((x) => x.active).length}</dd><dt>Services</dt><dd>{b.services.filter((s) => s.active).map((s) => s.name).join(', ')}</dd></dl>
              <p className="sub">WashOut checks every business before customers can book it.</p><Problem>{save.error?.message}</Problem>
              {can('submit') ? <Button busy={save.busy} onClick={() => save.run(async () => { await put('POST', `/business/${b.id}/submit`, {}); setSent(true); cache.invalidateQueries({ queryKey: ['mine'] }); })}>Send for review</Button> : <Note>Only the owner can send this for review.</Note>}</>)}
        </div>
      </section>
    </div>
  );
}
