import type { Wash } from './api.ts';
import { html } from './html.ts';
import { APP_READY, Card, EMAIL, KIND, OWNERS, QUESTIONS, SERVICES, SITE, STORE, type Contact, call, crumbs, faq, faqFacts, followed, page, picture, receipt, rise, stamps, tel, trail } from './pages.ts';

type Steps = [string, string][];
const HOME: Steps[number] = ['WashOut', '/'];
const next = (title: string, text: string, href: string, label: string) => html`<section class="app"><div class="wrap sec">${rise('h2', title)}<p class="lead">${text}</p><a class="btn main" href="${href}">${label}</a></div></section>`;

const STAGES: [string, string][] = [
  ['Find a car wash', 'Search by area, service, rating and what is on site, such as a café or a waiting area. Every car wash shows photos, opening hours and prices.'],
  ['Choose what your car needs', 'Pick one service or several. The price is for your kind of vehicle, and you see the total before you book.'],
  ['Pick a free time', 'Only times with a free bay are shown. Once you book, that time is held for your vehicle.'],
  ['Drive in', 'The team already knows your number plate and what you booked. Hand over the keys.'],
  ['Follow the wash', 'See when your car is received, being washed and ready. You do not have to wait beside it.'],
  ['Collect and rate', 'Check the car, take your keys and tell other drivers how it went.'],
];
export const how = (c: Contact) => page({
  path: '/how-it-works', over: true, phone: c, title: 'How WashOut works | Book a car wash in Kenya', description: 'Find a car wash, choose a service, pick a free time and follow the wash until your car is ready. See how booking, paying and cancelling work.',
  facts: [trail([HOME, ['How it works', '/how-it-works']]), { '@context': 'https://schema.org', '@type': 'HowTo', name: 'How to book a car wash with WashOut', step: STAGES.map(([name, text], i) => ({ '@type': 'HowToStep', position: i + 1, name, text })) }],
  body: html`
<section class="hero">${picture({ name: 'foam', widths: [800, 1280, 1920], sizes: '100vw', alt: 'A car covered in white foam in an indoor wash bay', ratio: [2400, 1600], first: true })}<div>${rise('h1', 'Six steps to a clean car.')}<p>Most of it happens before you leave home.</p></div></section>
<section class="wrap sec"><h2 class="skip">The steps</h2><ol class="stages">${STAGES.map(([t, p]) => html`<li><h3>${t}</h3><p>${p}</p></li>`)}</ol></section>
${followed}
${receipt}
<section class="wrap sec">${rise('h2', 'When plans change')}<div class="facts"><div><h3>Move it</h3><p>Pick another free time in the app, up to the limit the car wash sets.</p></div><div><h3>Cancel it</h3><p>Cancel within the limit and a payment made in the app goes back to the M-Pesa number or card you used.</p></div><div><h3>Too late for both?</h3><p>Call the car wash. Their number is on your booking.</p></div></div></section>
${next('Ready when you are.', 'See who is open, what they do and what it costs.', '/car-washes', 'Find a car wash')}`,
});

interface Detail { title: string; lead: string; about: string; does: string[]; when: string[]; ask: [string, string][]; search: string }
const DETAILS: Record<string, Detail> = {
  exterior: {
    title: 'Exterior car wash', lead: 'Dust, mud and road film off the paint, glass and wheels.', search: 'Foam, rinse, dry and tyres.',
    about: 'Loose dirt is rinsed away first, so it is not rubbed into the paint. Foam softens what is left, the body is washed by hand, and the car is dried so water does not leave marks.',
    does: ['Rinse to loosen mud and dust', 'Foam and hand wash', 'Wheels, tyres and arches', 'Glass and mirrors', 'Drying'], when: ['After rain or a dusty road', 'When bird droppings or tree sap land on the paint, as both can mark it', 'Before a wax or polish'],
    ask: [['Is the engine washed too?', 'Not as part of an exterior wash. Some car washes list an engine wash as a separate service.'], ['Does a bigger car cost more?', 'Usually. Each car wash sets a price for each kind of vehicle, and you see yours before you book.']],
  },
  interior: {
    title: 'Interior car cleaning', lead: 'The part of the car you actually sit in.', search: 'Vacuum, dashboard, seats and windows.',
    about: 'The cabin is emptied of dust first, then the surfaces you touch are wiped down and the glass is cleaned from the inside, where haze builds up and makes night driving harder.',
    does: ['Vacuum of seats, floor and boot', 'Dashboard, doors and console', 'Inside of the windows', 'Floor mats shaken or washed'], when: ['After a long trip or a school run', 'When the windscreen looks hazy at night', 'Before you sell or hand over the car'],
    ask: [['Should I empty the car first?', 'Yes, please. Take out valuables and anything you do not want moved.'], ['Are stains removed?', 'Light marks often come out. For deep stains in fabric, choose carpets and mats or upholstery cleaning.']],
  },
  carpets: {
    title: 'Car carpet and mat cleaning', lead: 'For spills, mud and the smell that stays after them.', search: 'Shampooed, rinsed and extracted.',
    about: 'Shampoo is worked into the fabric and then drawn back out with the dirt. Carpets hold water, so the car needs time to dry before the windows are closed for the night.',
    does: ['Vacuum before any water', 'Shampoo on carpets and mats', 'Rinse and extraction', 'Airing to dry'], when: ['After a spill, the sooner the better', 'At the end of the rainy season', 'When a smell comes back after an interior clean'],
    ask: [['How long does drying take?', 'It depends on the fabric and the weather. Ask the car wash when you drop off the car, and plan for it to be damp for a while.'], ['Can I book only the mats?', 'Where the car wash lists mats as their own service, yes.']],
  },
  detailing: {
    title: 'Car detailing', lead: 'Slow, careful work on the paint and the small places.', search: 'Polish, wax and the small places.',
    about: 'Detailing starts where a wash ends. Polish evens out light marks in the paint, and wax leaves a layer that helps water run off. It takes longer, so book it for a day you do not need the car.',
    does: ['Full wash before any polish', 'Polish for light marks and dull paint', 'Wax to protect the finish', 'Badges, seams, trims and lights'], when: ['When the paint looks dull even after a wash', 'Before a wedding, a sale or a long stay outdoors', 'Once or twice a year to keep the finish'],
    ask: [['Will scratches disappear?', 'Light marks often fade. Scratches that go through the paint need a body shop.'], ['How long should I plan for?', 'Each car wash shows the time its service takes. Detailing can take several hours.']],
  },
};
const KINDS: Record<string, string[]> = { exterior: ['exterior', 'full'], interior: ['interior', 'full'], carpets: ['carpet', 'mats', 'upholstery'], detailing: ['detailing', 'waxing', 'polishing'] };
const ROOT: Steps = [HOME, ['Services', '/services']];
export const SERVICE_PATHS = SERVICES.map(([id]) => `/services/${id}`);

export const services = (c: Contact) => page({
  path: '/services', phone: c, title: 'Car wash services | Exterior, interior, detailing | WashOut', description: 'What an exterior wash, interior clean, carpet clean and detailing include, when your car needs each one, and where to book it in Kenya.', facts: [trail(ROOT)],
  body: html`<div class="wrap top">${crumbs(ROOT)}<h1>What does your car need?</h1><p class="lead">Four kinds of care. Each car wash sets its own list and prices.</p></div>
<div class="wrap rows">${SERVICES.map(([id, name, , alt]) => html`<a href="/services/${id}"><figure>${picture({ name: id, widths: [480, 900], sizes: '(max-width: 760px) 100vw, 45vw', alt, ratio: [900, 1125] })}</figure><div><h2>${name}</h2><p class="lead">${DETAILS[id]!.about}</p><span class="more">About ${name.toLowerCase()}</span></div></a>`)}</div>
${next('Find it near you.', 'Compare prices for your vehicle and opening hours.', '/car-washes', 'Find a car wash')}`,
});
export function service(id: string, all: Wash[], c: Contact): string | null {
  const d = DETAILS[id], s = SERVICES.find(([x]) => x === id);
  if (!d || !s) return null;
  const path = `/services/${id}`, steps: Steps = [...ROOT, [s[1], path]], who = all.filter((w) => w.kinds.some((k) => KINDS[id]!.includes(k)));
  return page({
    path, phone: c, title: `${d.title} in Kenya | WashOut`, description: `${d.search} What ${s[1].toLowerCase()} includes, when your car needs it, and car washes in Kenya that offer it.`,
    facts: [trail(steps), faqFacts(d.ask), { '@context': 'https://schema.org', '@type': 'Service', name: d.title, serviceType: KIND[KINDS[id]![0]!], description: d.about, areaServed: { '@type': 'Country', name: 'Kenya' }, url: SITE + path }],
    body: html`<section class="wrap split"><div>${crumbs(steps)}${rise('h1', d.title)}<p class="lead">${d.lead}</p><a class="btn main" href="#where">Who does this</a></div><figure>${picture({ name: id, widths: [480, 900], sizes: '(max-width: 1000px) 100vw, 45vw', alt: s[3], ratio: [900, 1125], first: true })}</figure></section>
<section class="wrap say"><p class="mid">${d.about}</p></section>
<section class="dark"><div class="wrap sec two"><div>${rise('h2', "What's usually included")}<ul class="ticks">${d.does.map((x) => html`<li>${x}</li>`)}</ul><p class="note">Each car wash lists exactly what it does on its own page.</p></div><div>${rise('h2', 'When to book it')}<ul class="ticks">${d.when.map((x) => html`<li>${x}</li>`)}</ul></div></div></section>
<section class="wrap sec" id="where">${rise('h2', 'Who does this')}${who.length ? html`<ul class="places">${who.slice(0, 9).map(Card)}</ul>` : html`<p class="lead">No car wash on WashOut lists this yet. New ones are checked and added as they join.</p><a class="btn" href="/car-washes">See all car washes</a>`}</section>
<section class="wrap sec" style="padding-top:0"><h2>Good to know</h2>${faq(d.ask)}</section>
<section class="wrap sec" style="padding-top:0"><h2>Other services</h2><ul class="links">${SERVICES.filter(([x]) => x !== id).map(([x, n, t]) => html`<li><a href="/services/${x}"><b>${n}</b><span>${t}</span></a></li>`)}</ul></section>`,
  });
}

export const app = (c: Contact) => page({
  path: '/app', phone: c, title: 'The WashOut app | Book and follow your car wash', description: 'Book a car wash, pay or keep paying at the gate, follow your car from drop-off to ready, and keep every receipt in one place. For Android.',
  facts: [trail([HOME, ['The app', '/app']])],
  body: html`<section class="wrap split"><div>${crumbs([HOME, ['The app', '/app']])}${rise('h1', 'Your car wash, in your pocket.')}<p class="lead">${APP_READY}</p><div class="row"><a class="btn main" href="${STORE ?? '/car-washes'}">${STORE ? 'Download the app' : 'Find a car wash'}</a></div></div>
<div class="phone"><picture><source type="image/avif" srcset="/img/app-booking.avif"><img src="/img/app-booking.webp" width="824" height="1830" alt="The WashOut app: choosing an exterior wash for KES 350 at 8:00 PM" fetchpriority="high"></picture></div></section>
<section class="wrap sec">${rise('h2', 'Everything about your wash, in one place.')}<div class="facts wide"><div><h3>Book in a few taps</h3><p>Your vehicles and favourite car washes are saved, so the next booking is quicker.</p></div><div><h3>Change it yourself</h3><p>Move or cancel a booking, add it to your calendar or send the place to someone.</p></div><div><h3>A wallet of receipts</h3><p>What is due, what is paid and what was refunded. WashOut never holds your money.</p></div><div><h3>Your summary</h3><p>What you spend each month, and when each vehicle was last washed.</p></div><div><h3>Free washes</h3><p>Where a car wash offers a loyalty card, your visits are counted for you.</p></div><div><h3>Locked to you</h3><p>Open it with your fingerprint. Sign out other phones from your profile.</p></div></div></section>
${followed}
${stamps}
${next(STORE ? 'Get the app.' : 'Start without it.', STORE ? 'Free on Android.' : 'Every car wash page has prices, hours and a number to call.', STORE ?? '/car-washes', STORE ? 'Download the app' : 'Find a car wash')}`,
});

export const help = (c: Contact) => page({
  path: '/help', phone: c, title: 'Help with bookings, payments and your account | WashOut', description: 'Answers about booking a car wash, paying, refunds, cancelling and running your car wash on WashOut, and how to reach a person.',
  facts: [faqFacts([...QUESTIONS, ...OWNERS]), trail([HOME, ['Help', '/help']])],
  body: html`<div class="wrap top">${crumbs([HOME, ['Help', '/help']])}<h1>How can we help?</h1><p class="lead">Short answers first. If yours is not here, write to <a href="mailto:${EMAIL}">${EMAIL}</a>${c && html` or call <a href="tel:${tel(c)}">${call(c)}</a>`}.</p></div>
<section class="wrap sec">${rise('h2', 'For drivers')}${faq([...QUESTIONS, ['The sign-in code did not arrive. What now?', 'Check the phone number or email, wait a minute, then ask for a new code. Look in your spam folder for email codes.'], ['How do I delete my account?', 'In the app, open Profile and choose to delete your account. Car washes keep their booking and payment records, without your name or number.']])}</section>
<section class="dark"><div class="wrap sec">${rise('h2', 'For car washes')}${faq(OWNERS)}</div></section>
${next('Still stuck?', 'Tell us what happened and, if you have one, your booking number.', '/contact', 'Contact us')}`,
});

export const contact = (c: Contact) => page({
  path: '/contact', phone: c, title: 'Contact WashOut | Phone and email support in Kenya', description: `Reach WashOut by email at ${EMAIL}${c ? ` or by phone on ${call(c)}` : ''}. Help with bookings, payments, and listing your car wash.`,
  facts: [trail([HOME, ['Contact', '/contact']]), { '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact WashOut', url: `${SITE}/contact` }],
  body: html`<div class="wrap top">${crumbs([HOME, ['Contact', '/contact']])}<h1>Talk to us</h1><p class="lead">Choose whichever is easier.</p></div>
<section class="wrap reach"><h2 class="skip">Ways to reach us</h2><a href="mailto:${EMAIL}"><span>Email</span><b>${EMAIL}</b><small>Best for payments, refunds and anything with a picture.</small></a>${c && html`<a href="tel:${tel(c)}"><span>Phone</span><b>${call(c)}</b><small>Best when something is happening now.</small></a>`}</section>
<section class="wrap sec">${rise('h2', 'It helps to have')}<div class="facts"><div><h3>About a booking</h3><p>The booking number, which starts with WO, and the number plate.</p></div><div><h3>About a payment</h3><p>The M-Pesa or card receipt. Never send your PIN or full card number to anyone, including us.</p></div><div><h3>About your car wash</h3><p>The business name and the phone number you signed up with.</p></div></div></section>
${next('At the car wash right now?', 'The team there can help fastest. Their number is on your booking and on their page here.', '/car-washes', 'Find their page')}`,
});

export const about = (c: Contact) => page({
  path: '/about', over: true, phone: c, title: 'About WashOut | Car wash booking, made in Kenya', description: 'WashOut lets drivers in Kenya book a car wash without queuing, and gives car washes one screen to run their bays, their team and their day.',
  facts: [trail([HOME, ['About', '/about']])],
  body: html`
<section class="hero">${picture({ name: 'hero', widths: [800, 1280, 1920, 2400], sizes: '100vw', alt: 'A person rinsing foam off a clean grey sports car in a dark wash bay', ratio: [2400, 1600], first: true })}<div>${rise('h1', 'Time back, for both sides of the bay.')}<p>Drivers should not queue. Car washes should not stand empty at eleven on a Tuesday.</p></div></section>
<section class="wrap say"><p class="mid">One side waits while the other has nothing to do. WashOut puts the free times where drivers can see them.</p></section>
<section class="dark"><div class="wrap sec">${rise('h2', 'How we work')}<div class="facts"><div><h3>Prices first</h3><p>You see the full price for your vehicle before you book.</p></div><div><h3>Checked before listed</h3><p>A person reviews each car wash's details before drivers can see it.</p></div><div><h3>Your money is not ours</h3><p>Payments go through Paystack to the car wash. We take our commission and hold nothing for you.</p></div><div><h3>Reviews from real visits</h3><p>Only someone who finished a wash there can rate it.</p></div></div></div></section>
${next('Run a car wash?', 'Listing is free, and you can be taking bookings as soon as your details are checked.', '/for-car-washes', 'See how it works')}`,
});
