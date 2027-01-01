import { type Service, type Wash, areaPath, byArea, washPath } from './api.ts';
import { Html, data, html } from './html.ts';
import { css } from './style.ts';

export const SITE = 'https://washout.online', PORTAL = 'https://business.washout.online';
/** Put the store address here once the app is published, and every "Get the app" button goes straight to it. */
const STORE: string | null = null;
const APP = STORE ?? '/#app', JOIN = `${PORTAL}/create-account`;

const call = (p: string) => p.replace(/^\+254(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3').replace(/^(0\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
const tel = (p: string) => p.replace(/^0/, '+254').replace(/\s/g, '');
const kes = (n: number) => `KES ${n.toLocaleString('en-US')}`;
const clock = (t: string) => { const [h = 0, m = 0] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 || h === 24 ? 'am' : 'pm'}`; };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], WEEK = [1, 2, 3, 4, 5, 6, 0];
const KIND: Record<string, string> = { exterior: 'exterior wash', interior: 'interior cleaning', full: 'full wash', detailing: 'detailing', waxing: 'waxing', polishing: 'polishing', upholstery: 'upholstery', carpet: 'carpet cleaning', mats: 'floor mats', engine: 'engine wash' };
const HAS: Record<string, string> = { shop: 'Mini mart', cafe: 'Café', waiting: 'Waiting area', wifi: 'Wi-Fi', toilets: 'Toilets', parts: 'Car accessories', tyres: 'Tyre service' };
const join = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const kinds = (w: Wash) => w.kinds.flatMap((k) => KIND[k] ?? []);

const mark = html`<svg viewBox="0 0 825 365" aria-hidden="true"><path fill="#FF8500" d="M196 101C300 35 400 5 495 5C690 5 819 100 819 200C819 245 800 280 770 302C775 150 640 43 455 43C360 43 270 65 196 101Z"/><g fill="currentColor"><path d="M6 320C4 220 30 150 160 140C185 138 200 139 221 138C290 90 330 76 405 76C500 76 570 95 636 132C500 148 400 158 300 159C250 160 210 160 175 164C60 176 28 215 28 312Z"/><path d="M75 307C150 225 290 176 480 175L689 176L655 230C440 226 250 250 75 307Z"/><path d="M703 210C712 245 747 272 747 311C747 337 726 357 700 357C674 357 653 337 653 311C653 272 694 245 703 210Z"/></g></svg>`;
const logo = html`<a class="logo" href="/" aria-label="WashOut home">${mark}<span>Wash<b>Out</b></span></a>`;

const set = (name: string, widths: number[], type: string) => widths.map((w) => `/img/${name}-${w}.${type} ${w}w`).join(', ');
const HERO = [800, 1280, 1920, 2400];
interface Shot { name: string; widths: number[]; sizes: string; alt: string; ratio: [number, number]; first?: boolean }
const picture = ({ name, widths, sizes, alt, ratio: [w, h], first }: Shot) => html`<picture><source type="image/avif" srcset="${set(name, widths, 'avif')}" sizes="${sizes}"><img src="/img/${name}-${widths[1] ?? widths[0]!}.webp" srcset="${set(name, widths, 'webp')}" sizes="${sizes}" width="${w}" height="${h}" alt="${alt}" ${first ? new Html('fetchpriority="high"') : new Html('loading="lazy" decoding="async"')}></picture>`;

/** Each word rises out of its own line. Screen readers and search engines still get plain text, with the spaces kept. */
const rise = (tag: 'h1' | 'h2', text: string) => { const words = text.split(' '); return new Html(`<${tag} class="rise">${words.map((w, i) => `<span><span style="--i:${i}">${html`${w}`.text}</span></span>`).join(' ')}</${tag}>`); };
const lit = (text: string) => html`<section class="wrap say"><p>${text.split(' ').map((w, i) => html`<span style="--i:${i}">${w}</span> `)}</p></section>`;
const opening = (shot: Shot, lines: string[]) => html`<section class="open"><div>${picture(shot)}<div class="shade"></div><ol>${lines.map((l, i) => html`<li style="--i:${i}">${l}</li>`)}</ol></div></section>`;

interface Page { path: string; title: string; description: string; body: Html; facts?: object[]; image?: string; over?: boolean; phone: string | null; index?: boolean }
export function page({ path, title, description, body, facts = [], image = `${SITE}/img/share.jpg`, over, phone, index = true }: Page): string {
  const url = SITE + path, home = path === '/';
  return html`<!doctype html>
<html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title><meta name="description" content="${description}">
${index ? html`<link rel="canonical" href="${url}"><meta name="robots" content="index, follow, max-image-preview:large">` : html`<meta name="robots" content="noindex">`}
<meta name="theme-color" content="#020a16"><link rel="icon" href="/mark.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/img/icon-180.png"><link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="website"><meta property="og:site_name" content="WashOut"><meta property="og:locale" content="en_KE"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/commissioner.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/figtree.woff2" as="font" type="font/woff2" crossorigin>
${home && html`<link rel="preload" as="image" type="image/avif" imagesrcset="${set('hero', HERO, 'avif')}" imagesizes="100vw" fetchpriority="high">`}
<style>${new Html(css)}</style>${facts.map(data)}</head>
<body class="${over ? 'over' : ''}"><a class="skip" href="#main">Skip to content</a>
<header class="bar"><button type="button" class="menu-btn" popovertarget="menu" aria-label="Menu"><i aria-hidden="true"></i><span>Menu</span></button>${logo}<div class="acts"><a class="btn list" href="/for-car-washes">List your car wash</a><a class="btn" href="${APP}">Get the app</a></div></header>
<div id="menu" popover><button type="button" class="close" popovertarget="menu" popovertargetaction="hide">Close</button><nav aria-label="Main"><ul><li><a href="/car-washes">Find a car wash</a></li><li><a href="/#how">How it works</a></li><li><a href="/#services">Services</a></li><li><a href="/for-car-washes">For car washes</a></li><li><a href="/#questions">Questions</a></li></ul>
<ul class="small"><li><a href="${PORTAL}/sign-in">Car wash sign in</a></li>${phone && html`<li><a href="tel:${tel(phone)}">Call us on ${call(phone)}</a></li>`}</ul></nav></div>
<main id="main">${body}</main>
<footer><div class="cols"><div>${logo}<p>Car wash booking in Kenya.</p></div>
<nav aria-label="Drivers"><h2>Drivers</h2><ul><li><a href="/car-washes">Find a car wash</a></li><li><a href="/#how">How it works</a></li><li><a href="${APP}">Get the app</a></li></ul></nav>
<nav aria-label="Car washes"><h2>Car washes</h2><ul><li><a href="/for-car-washes">List your car wash</a></li><li><a href="${PORTAL}/sign-in">Sign in</a></li></ul></nav>
<nav aria-label="WashOut"><h2>WashOut</h2><ul>${phone && html`<li><a href="tel:${tel(phone)}">${call(phone)}</a></li>`}<li><a href="${PORTAL}/terms">Terms and conditions</a></li><li><a href="${PORTAL}/privacy">Privacy notice</a></li></ul></nav></div>
<p class="end">© ${new Date().getUTCFullYear()} WashOut</p></footer></body></html>`.text;
}

const trail = (steps: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: steps.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) });
const crumbs = (steps: [string, string][]) => html`<nav aria-label="You are here"><ol class="crumbs">${steps.map(([n, p], i) => html`<li>${i < steps.length - 1 ? html`<a href="${p}">${n}</a>` : html`<span aria-current="page">${n}</span>`}</li>`)}</ol></nav>`;

const Card = (w: Wash) => html`<li><a href="${washPath(w)}">${w.photoUrls[0] ? html`<img src="${w.photoUrls[0]}" alt="${w.name} in ${w.area}" width="960" height="640" loading="lazy" decoding="async">` : html`<div class="none"></div>`}<h3>${w.name}</h3><p>${w.area}${w.fromPriceKes !== null && ` · from ${kes(w.fromPriceKes)}`}${!!w.reviewCount && w.rating != null && ` · ${w.rating.toFixed(1)} of 5 from ${w.reviewCount} review${w.reviewCount === 1 ? '' : 's'}`}</p></a></li>`;
const list = (all: Wash[]) => ({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: all.map((w, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + washPath(w), name: w.name })) });

const QUESTIONS: [string, string][] = [
  ['How do I book a car wash?', 'Open the WashOut app, choose a car wash near you, pick the services and your vehicle, then choose a free time. You see the full price before you book.'],
  ['How do I pay?', 'You can always pay at the car wash. Car washes that take payments in the app also accept M-Pesa and cards there.'],
  ['Can I cancel or change the time?', 'Yes, in the app, up to the time limit the car wash sets. The limit is shown before you book. If it has passed, call the car wash.'],
  ['What if I paid in the app and cancel?', 'If you cancel within the time limit, the payment is sent back to the M-Pesa number or card you used.'],
  ['Will I know when my car is ready?', 'Yes. You can follow the wash in the app, and you get a message when your car is ready to collect.'],
  ['Who sets the prices?', 'Each car wash sets its own prices for each kind of vehicle. WashOut shows them before you book.'],
];
const faq = (items: [string, string][]) => html`<div class="ask">${items.map(([q, a]) => html`<details name="questions"><summary>${q}</summary><p>${a}</p></details>`)}</div>`;
const faqFacts = (items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });

const slot = (from: number, span: number, plate: string, what: string, state = '') => html`<span class="${state}" style="--at:${from};grid-column:${from + 2}/span ${span}"><b>${plate}</b>${what}</span>`;
/** The same bay plan the portal shows on its Today page, with made-up bookings. */
const day = html`<div class="day-wrap"><div class="day" role="img" aria-label="An example day in the WashOut portal: three wash bays from 8 am to 6 pm, with each booked car shown in its bay"><div aria-hidden="true">
<div class="hours"><span></span>${Array.from({ length: 10 }, (_, i) => html`<span style="grid-column:${2 + i * 2}/span 2">${clock(`${8 + i}:00`)}</span>`)}</div>
<div class="bay"><b>Bay 1</b>${slot(0, 3, 'KDL 123A', 'Full wash', 'done')}${slot(4, 2, 'KCZ 907T', 'Exterior', 'done')}${slot(7, 4, 'KDA 551Q', 'Washing now', 'on')}${slot(13, 3, 'KBX 318J', 'Full wash')}</div>
<div class="bay"><b>Bay 2</b>${slot(1, 4, 'KDK 482C', 'Interior', 'done')}${slot(6, 3, 'KDG 204M', 'Washing now', 'on')}${slot(10, 2, 'KCA 776P', 'Exterior')}${slot(14, 4, 'KDM 019R', 'Detailing')}</div>
<div class="bay"><b>Bay 3</b>${slot(0, 2, 'KBY 645D', 'Exterior', 'done')}${slot(3, 3, 'KDH 380L', 'Full wash', 'done')}${slot(9, 3, 'KDC 512W', 'Carpets')}${slot(16, 2, 'KCV 231E', 'Exterior')}</div><div class="line"><i></i></div></div></div><p class="note">An example day, as a car wash sees it.</p></div>`;

const SERVICES: [string, string, string, string][] = [
  ['exterior', 'Exterior wash', 'Foam, rinse, dry and tyres.', 'A white car being rinsed with a pressure hose in a wash bay'],
  ['interior', 'Interior cleaning', 'Vacuum, dashboard, seats and windows.', 'A person wiping the seats inside a car'],
  ['carpets', 'Carpets and mats', 'Shampooed, rinsed and extracted.', 'A gloved hand cleaning a car carpet with an extraction nozzle'],
  ['detailing', 'Detailing', 'Polish, wax and the small places.', 'Foam running over the headlight of a black car'],
];

export function home(all: Wash[], phone: string | null): string {
  const org = { '@context': 'https://schema.org', '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'WashOut', url: `${SITE}/`, logo: `${SITE}/img/icon-512.png`, areaServed: { '@type': 'Country', name: 'Kenya' }, ...(phone && { contactPoint: { '@type': 'ContactPoint', telephone: tel(phone), contactType: 'customer support', areaServed: 'KE' } }) };
  return page({
    path: '/', over: true, phone, title: 'WashOut | Book a car wash in Kenya', description: 'Find a car wash near you, see the price, pick a free time and drive in without queuing. Exterior, interior, carpets and detailing across Kenya.',
    facts: [org, { '@context': 'https://schema.org', '@type': 'WebSite', name: 'WashOut', url: `${SITE}/`, inLanguage: 'en-KE', publisher: { '@id': `${SITE}/#organization` } }, faqFacts(QUESTIONS)],
    body: html`
<section class="hero">${picture({ name: 'hero', widths: HERO, sizes: '100vw', alt: 'A person rinsing foam off a clean grey sports car in a dark wash bay', ratio: [2400, 1600], first: true })}<div>${rise('h1', 'A cleaner car, without the queue.')}<p>Find a car wash near you, pick a time, and drive in when it's yours.</p><a class="btn main" href="/car-washes">Find a car wash</a></div></section>
${lit('You should not lose a Saturday morning waiting for a bay. Choose your time, and the bay is yours when you arrive.')}
<section class="wrap sec" id="how" style="padding-top:0"><div class="book"><div>${rise('h2', 'Book the bay before you leave home.')}<ol class="steps">
<li><h3>Choose a car wash</h3><p>Compare prices, services, photos and opening hours near you.</p></li><li><h3>Pick a free time</h3><p>The bay is held for your vehicle, so nobody is ahead of you.</p></li><li><h3>Follow the wash</h3><p>See when your car is received, being washed and ready to collect.</p></li></ol></div>
<div class="phone"><picture><source type="image/avif" srcset="/img/app-booking.avif"><img src="/img/app-booking.webp" width="824" height="1830" alt="The WashOut app: choosing an exterior wash for KES 350 at 8:00 PM" loading="lazy" decoding="async"></picture></div></div></section>
<section class="halves" aria-label="Who WashOut is for">
<div class="half">${picture({ name: 'driver', widths: [600, 1000, 1400], sizes: '(max-width: 760px) 100vw, 50vw', alt: 'A person washing a white car by hand with a sponge', ratio: [1280, 1600] })}<div>${rise('h2', 'For drivers')}<p>Know the price and the time before you go. Pay at the car wash, or in the app where it is offered.</p><a class="btn" href="/car-washes">Find a car wash</a></div></div>
<div class="half">${picture({ name: 'owner', widths: [600, 1000, 1400], sizes: '(max-width: 760px) 100vw, 50vw', alt: 'A car wash worker spraying a car with a pressure hose', ratio: [1280, 1600] })}<div>${rise('h2', 'For car washes')}<p>Fill the quiet hours, see every bay at a glance, and know what the day earned.</p><a class="btn" href="/for-car-washes">List your car wash</a></div></div></section>
${opening({ name: 'foam', widths: [800, 1280, 1920], sizes: '100vw', alt: 'A car covered in white foam in an indoor wash bay', ratio: [2400, 1600] }, ['Drive in.', 'Hand over the keys.', 'Drive out clean.'])}
<section class="wrap sec" id="services">${rise('h2', 'Whatever the road left behind.')}<ul class="cards">${SERVICES.map(([id, name, text, alt], i) => html`<li style="--i:${i}"><figure>${picture({ name: id, widths: [480, 900], sizes: '(max-width: 1000px) 50vw, 25vw', alt, ratio: [900, 1125] })}</figure><h3>${name}</h3><p>${text}</p></li>`)}</ul></section>
<section class="dark"><div class="wrap sec">${rise('h2', 'Every bay, all day, on one screen.')}<p class="lead">Car washes run the whole day from WashOut: bookings from the app, walk-ins at the gate, and who is washing what.</p>${day}<a class="btn" href="/for-car-washes">See it for your car wash</a></div></section>
${all.length > 0 && html`<section class="wrap sec">${rise('h2', 'On WashOut now')}<ul class="places">${all.slice(0, 6).map(Card)}</ul><a class="btn" href="/car-washes">All car washes</a></section>`}
<section class="app" id="app"><div class="wrap sec">${rise('h2', STORE ? 'Get the WashOut app' : 'The app is on its way.')}<p class="lead">${STORE ? 'Book, pay and follow your wash from your phone.' : 'WashOut for Android is not in the app store yet. Until it is, find a car wash here and call them to book.'}</p><div class="row"><a class="btn main" href="${STORE ?? '/car-washes'}">${STORE ? 'Download the app' : 'Find a car wash'}</a>${phone && html`<a class="btn" href="tel:${tel(phone)}">Call ${call(phone)}</a>`}</div></div></section>
<section class="wrap sec" id="questions">${rise('h2', 'Questions')}${faq(QUESTIONS)}</section>`,
  });
}

const OWNERS: [string, string][] = [
  ['What does it cost to join?', 'Nothing. Listing your car wash and taking bookings is free. WashOut earns a small commission on washes customers pay for in the app, or you can choose a monthly plan and pay no commission.'],
  ['Do I pay commission on walk-ins?', 'No. Walk-ins and washes paid at your car wash carry no commission.'],
  ['When do I get my money?', "App payments go to your own M-Pesa, till or bank account through Paystack. WashOut does not hold your customers' money."],
  ['What do I need to get started?', 'Your location, opening hours, number of bays, a photo, and your services with prices. We check the details before customers can see you.'],
  ['Can my team use it?', 'Yes. Invite managers, front desk and wash bay staff. Each person sees only what their job needs.'],
];
export const owners = (phone: string | null) => page({
  path: '/for-car-washes', over: true, phone, title: 'List your car wash on WashOut | Free car wash booking system', description: 'Take bookings, log walk-ins, plan every bay and see what each day earned. Free to join for car washes in Kenya. No commission on walk-ins.',
  facts: [faqFacts(OWNERS), trail([['WashOut', '/'], ['For car washes', '/for-car-washes']])],
  body: html`
<section class="hero">${picture({ name: 'foam', widths: [800, 1280, 1920], sizes: '100vw', alt: 'A car covered in white foam in an indoor wash bay', ratio: [2400, 1600], first: true })}<div>${rise('h1', 'Keep every bay working.')}<p>Take bookings, log walk-ins and run the whole day from your phone or computer.</p><a class="btn main" href="${JOIN}">List your car wash</a></div></section>
<section class="dark"><div class="wrap sec">${rise('h2', 'Every bay, all day, on one screen.')}<p class="lead">See what is washing, what is next and which bay is free.</p>${day}</div></section>
<section class="wrap sec">${rise('h2', 'Less paper, fewer empty hours.')}<div class="facts"><div><h3>Bookings that fill gaps</h3><p>Customers see your free times and book them, even while you are closed.</p></div><div><h3>Walk-ins in seconds</h3><p>Type the plate, pick the service, and the next free bay is suggested.</p></div><div><h3>Money you can follow</h3><p>See payments, refunds, busy hours and your best services.</p></div><div><h3>Customers who return</h3><p>Collect reviews and offer a free wash after a number of visits.</p></div></div></section>
<section class="app"><div class="wrap sec">${rise('h2', 'Two ways to pay. Joining is free.')}<div class="facts"><div><h3>Pay as you go</h3><p>A small commission on washes paid in the app. Nothing on walk-ins or washes paid at your car wash.</p></div><div><h3>Monthly plan</h3><p>One fixed price a month and no commission. Change between the two from the portal.</p></div></div><a class="btn" href="${JOIN}">Create your account</a></div></section>
<section class="wrap sec">${rise('h2', 'Questions from owners')}${faq(OWNERS)}</section>`,
});

export function directory(all: Wash[], phone: string | null): string {
  const areas = byArea(all), steps: [string, string][] = [['WashOut', '/'], ['Car washes', '/car-washes']];
  return page({
    path: '/car-washes', phone, title: 'Car washes near you in Kenya | Prices and hours | WashOut', description: `Compare car washes in Kenya${areas.length ? `, including ${join(areas.slice(0, 4).map(([a]) => a))}` : ''}. See services, prices for your vehicle, photos and opening hours.`, facts: [list(all), trail(steps)],
    body: html`<div class="wrap top">${crumbs(steps)}<h1>Find a car wash</h1><p class="lead">Prices, services and opening hours, straight from each car wash.</p></div>
${all.length ? areas.map(([area, items]) => html`<section class="wrap" style="padding-top:64px"><h2 style="font-size:1.75rem"><a href="${areaPath(area)}">${area}</a></h2><ul class="places" style="margin-top:24px">${items.map(Card)}</ul></section>`) : html`<div class="wrap"><p class="lead">No car washes are listed yet.</p></div>`}
<section class="wrap sec"><h2>Is your car wash missing?</h2><p class="lead">Listing is free, and customers can book you as soon as we have checked your details.</p><a class="btn" href="/for-car-washes">List your car wash</a></section>`,
  });
}

export function areaPage(area: string, items: Wash[], phone: string | null): string {
  const path = areaPath(area), steps: [string, string][] = [['WashOut', '/'], ['Car washes', '/car-washes'], [area, path]], from = Math.min(...items.flatMap((w) => w.fromPriceKes ?? [])), does = [...new Set(items.flatMap(kinds))];
  const about = `${items.length} car wash${items.length === 1 ? '' : 'es'} in ${area}${Number.isFinite(from) ? `, from ${kes(from)}` : ''}${does.length ? `. Services include ${join(does.slice(0, 4))}` : ''}.`;
  return page({
    path, phone, title: `Car wash in ${area} | Prices and opening hours | WashOut`, description: `${about} See photos, prices for your vehicle and opening hours.`, facts: [list(items), trail(steps)],
    body: html`<div class="wrap top">${crumbs(steps)}<h1>Car wash in ${area}</h1><p class="lead">${about}</p></div><section class="wrap sec" style="padding-top:64px"><h2 style="font-size:1.75rem">Prices and opening hours</h2><ul class="places" style="margin-top:24px">${items.map(Card)}</ul></section>`,
  });
}

/** Days with the same times are joined: "Monday to Saturday". */
function openTimes(w: Wash): [string, string][] {
  const out: { first: number; last: number; time: string }[] = [];
  for (const d of WEEK) { const h = w.hours.find((x) => x.weekday === d), time = h ? `${clock(h.opens)} to ${clock(h.closes)}` : 'Closed', prev = out.at(-1); if (prev?.time === time) prev.last = d; else out.push({ first: d, last: d, time }); }
  return out.map((x) => [x.first === x.last ? DAYS[x.first]! : `${DAYS[x.first]!.slice(0, 3)} to ${DAYS[x.last]!.slice(0, 3)}`, x.time]);
}

export function washPage(w: Wash & { services: Service[] }, names: Map<string, string>, phone: string | null): string {
  const path = washPath(w), steps: [string, string][] = [['WashOut', '/'], ['Car washes', '/car-washes'], [w.area, areaPath(w.area)], [w.name, path]], map = `https://www.google.com/maps/search/?api=1&query=${w.lat},${w.lng}`;
  const prices = w.services.flatMap((s) => s.prices.map((p) => p.priceKes)), low = prices.length ? Math.min(...prices) : null, high = Math.max(...prices), does = [...new Set(w.services.map((s) => s.name))], rated = !!w.reviewCount && w.rating != null, order = [...names.keys()];
  const business = {
    '@context': 'https://schema.org', '@type': 'AutoWash', '@id': SITE + path, url: SITE + path, name: w.name, ...(w.description && { description: w.description }), ...(w.photoUrls.length && { image: w.photoUrls }), ...(w.phone && { telephone: w.phone }),
    address: { '@type': 'PostalAddress', streetAddress: w.address, addressLocality: w.area, addressCountry: 'KE' }, geo: { '@type': 'GeoCoordinates', latitude: w.lat, longitude: w.lng }, hasMap: map, currenciesAccepted: 'KES', ...(low !== null && { priceRange: `${kes(low)} to ${kes(high)}` }),
    openingHoursSpecification: w.hours.map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAYS[h.weekday]}`, opens: h.opens, closes: h.closes })),
    makesOffer: w.services.filter((s) => s.prices.length).map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.name }, priceCurrency: 'KES', price: Math.min(...s.prices.map((p) => p.priceKes)) })),
    ...(rated && { aggregateRating: { '@type': 'AggregateRating', ratingValue: w.rating, reviewCount: w.reviewCount, bestRating: 5, worstRating: 1 } }),
  };
  return page({
    path, phone, title: `${w.name}, ${w.area} | Car wash prices and hours | WashOut`, image: w.photoUrls[0], facts: [business, trail(steps)],
    description: `${w.name}, a car wash in ${w.area}${low !== null ? `, from ${kes(low)}` : ''}. ${does.length ? `${join(does.slice(0, 3))}. ` : ''}Prices for your vehicle, photos, opening hours and directions.`,
    body: html`<div class="wrap top">${crumbs(steps)}<h1>${w.name}</h1><p class="lead">${w.address}, ${w.area}${rated && ` · ${w.rating!.toFixed(1)} of 5 from ${w.reviewCount} review${w.reviewCount === 1 ? '' : 's'}`}</p>
${w.photoUrls.length > 0 && html`<div class="shots">${w.photoUrls.slice(0, 3).map((u, i) => html`<img src="${u}" alt="${w.name}, ${i ? `photo ${i + 1}` : `car wash in ${w.area}`}" width="960" height="640" ${i ? new Html('loading="lazy"') : new Html('fetchpriority="high"')}>`)}</div>`}</div>
<div class="wrap sec detail" style="padding-top:64px"><div>
<section><h2>Services and prices</h2>${w.services.map((s) => html`<div class="serve"><h3>${s.name}</h3><p>${s.inclusions} · about ${s.durationMinutes} minutes</p>${s.prices.length > 0 && html`<table class="price"><caption class="skip">${s.name} prices</caption><tbody>${s.prices.toSorted((a, b) => order.indexOf(a.categoryId) - order.indexOf(b.categoryId)).map((p) => html`<tr><th scope="row">${names.get(p.categoryId) ?? 'Other vehicle'}</th><td>${kes(p.priceKes)}</td></tr>`)}</tbody></table>`}</div>`)}</section>
${w.description && html`<section><h2>About</h2><p class="lead">${w.description}</p></section>`}
${!!w.amenities?.length && html`<section><h2>At the car wash</h2><p class="lead">${join(w.amenities.flatMap((a) => HAS[a] ?? []))}</p></section>`}</div>
<aside class="side" aria-label="Opening hours and contact"><h2>Opening hours</h2><dl>${openTimes(w).map(([d, t]) => html`<dt>${d}</dt><dd>${t}</dd>`)}</dl>${w.phone && html`<a class="btn main" href="tel:${tel(w.phone)}">Call ${call(w.phone)}</a>`}<a class="btn" href="${map}" target="_blank" rel="noopener">Get directions</a></aside></div>`,
  });
}

const message = (title: string, text: string) => page({ path: '/', index: false, phone: null, title: `${title} | WashOut`, description: text, body: html`<section class="wrap sec"><h1>${title}</h1><p class="lead">${text}</p><a class="btn" href="/car-washes">Find a car wash</a></section>` });
export const missing = () => message('This page is not here', 'The address may be wrong, or the car wash may have left WashOut.');
export const broken = () => message("We can't show this right now", 'Please try again in a minute.');
