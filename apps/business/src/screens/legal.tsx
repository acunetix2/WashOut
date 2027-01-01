import { useQuery } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { get } from '../api.ts';
import { phone as showPhone } from '../format.ts';
import { Logo } from '../ui.tsx';

// Say only what WashOut really does. Change UPDATED whenever the wording changes.
const UPDATED = '1 January 2027';

export const LegalLinks = () => (
  <footer className="legal-links"><Link to="/terms">Terms and conditions</Link><Link to="/privacy">Privacy notice</Link><span>© {new Date().getFullYear()} WashOut</span></footer>
);

function Contact() {
  const q = useQuery({ queryKey: ['support'], queryFn: () => get<{ phone: string | null }>('/support'), staleTime: Infinity });
  const mail = <a href="mailto:support@washout.online">support@washout.online</a>;
  return q.data?.phone ? <>Write to {mail} or call <a href={`tel:${q.data.phone}`}>{showPhone(q.data.phone)}</a>.</> : <>Write to {mail}.</>;
}

function Page({ title, intro, sections }: { title: string; intro: string; sections: [title: string, body: ReactNode][] }) {
  useEffect(() => { document.title = `${title} | WashOut Business`; scrollTo(0, 0); return () => { document.title = 'WashOut Business'; }; }, [title]);
  return (
    <div className="legal">
      <header><Link to="/" aria-label="WashOut Business home"><Logo suffix /></Link></header>
      <main><h1>{title}</h1><p className="sub">Last updated {UPDATED}</p><p>{intro}</p>
        {sections.map(([t, body], i) => <section key={t}><h2>{i + 1}. {t}</h2>{body}</section>)}
      </main>
      <LegalLinks />
    </div>
  );
}
const List = ({ items }: { items: ReactNode[] }) => <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

export const Terms = () => (
  <Page title="Terms and conditions" intro="These terms apply when you use WashOut Business to run a car wash, as an owner or as a member of a team. By creating an account you agree to them. If you do not agree, please do not use WashOut Business." sections={[
    ['What WashOut does', <p>WashOut helps customers find a car wash and book a time, and gives car washes tools to manage bookings, walk-ins, bays and staff. WashOut does not wash vehicles. The service is an agreement between the customer and the car wash.</p>],
    ['Your account', <List items={['Give your real name and a phone number you control, and keep them up to date.', 'Keep your password and sign-in codes private. WashOut will never ask you for a code.', 'If you own the business, you decide who joins your team and what they can do. Remove people when they leave.', 'Tell us straight away if you think someone else has used your account.']} />],
    ['Registering your car wash', <><p>You must have the right to act for the business you register, and hold the licences and permits the law requires for it.</p><p>We check every business before customers can see it. We may ask for more information, or decline a business, and we will tell you why.</p></>],
    ['Your listing', <List items={['Your prices, services, opening hours and address must be correct and kept up to date.', 'Use photos of your own place that you have the right to use. You allow WashOut to show your listing and photos in order to promote and run the service.', 'Do not mislead customers or copy another business.']} />],
    ['Bookings', <List items={['Honour the bookings you confirm, at the time and price the customer was shown.', 'You choose whether bookings are confirmed automatically or by you, and how late customers can cancel or move them. Customers are held to the rules shown for your car wash.', 'If you cannot serve a customer, cancel or move the booking in WashOut as early as you can so they are told.']} />],
    ['Reviews and loyalty cards', <List items={['Customers can review a wash they booked in the app. Reviews are public. You can reply, but you cannot remove a review. Ask us if one is abusive, fake or shows private details.', 'Do not write reviews of your own car wash, or pay or pressure anyone for one.', 'If you turn on a loyalty card, you must honour the free washes customers earn, and you cover their cost.']} />],
    ['Payments in the app', <List items={['Customers can pay in the WashOut app by M-Pesa or card once you add your payout details. They can also pay you at your car wash.', 'Paystack handles app payments and sends your share to the M-Pesa number, till or bank account you gave. WashOut does not hold your money. When it reaches you depends on Paystack.', 'Check your payout details carefully. We cannot get back money sent to details you entered wrongly.', 'If a booking paid in the app is cancelled, the customer is refunded the full price through Paystack.', 'Taxes and any receipts the law requires for your services are your responsibility.']} />],
    ['What WashOut costs', <><p>For washes paid in the app, you choose a plan. Starter has no monthly price, and WashOut keeps a commission from each payment. Growth has a monthly price and a lower commission. Pro has a higher monthly price and no commission. The current prices are on the Payments page of your account. Paystack's own fee is separate, and comes out of your share on every plan.</p><p>There is no commission on walk-ins or on washes paid at your car wash. A monthly plan covers one month and does not renew by itself. When it ends you go back to Starter. If you move from Growth to Pro, the Growth days you have not used are taken off the price. We will tell you before a price goes up, and you can stop using WashOut if you do not accept it.</p></>],
    ['Vehicles and customer care', <p>You are responsible for the quality of your work, for your staff, and for vehicles and belongings while they are in your care. Deal with complaints fairly and promptly. We may ask you for information to help settle a problem.</p>],
    ['Customer information', <p>You see customer names, phone numbers and vehicle details so you can carry out their bookings. Use them only for that, keep them safe, and follow Kenya's Data Protection Act, 2019. Do not sell them, share them, or use them for marketing without the customer's permission.</p>],
    ['Using WashOut fairly', <p>Do not make false bookings, break the law, harass anyone, try to get into other accounts, or interfere with how WashOut works.</p>],
    ['When WashOut is not available', <p>We work to keep WashOut running, but we cannot promise it will always be available or free of mistakes. Keep a way to serve customers when you are offline.</p>],
    ['Responsibility', <p>WashOut is not responsible for the services a car wash provides, or for what customers do. As far as the law allows, we are not responsible for lost income or other indirect losses from using WashOut. Nothing in these terms removes rights or responsibilities that the law does not allow to be removed.</p>],
    ['Suspending or closing an account', <p>You can delete your account at any time under Your account, once open bookings are finished or cancelled. If you own a business, deleting your account closes it: customers can no longer find it and your team loses access. We may suspend a business or account that breaks these terms or puts customers at risk, and we will give the reason.</p>],
    ['Changes to these terms', <p>We may update these terms. The date at the top shows the latest version. We will tell you about important changes before they apply.</p>],
    ['Law and contact', <p>The laws of Kenya apply to these terms. Questions or complaints? <Contact /> How we use personal information is explained in our <Link to="/privacy">privacy notice</Link>.</p>],
  ]} />
);

export const Privacy = () => (
  <Page title="Privacy notice" intro="This notice explains what personal information WashOut Business keeps about you, why, and what you can ask us to do with it." sections={[
    ['What we keep', <List items={[
      <><b>Your name, phone number and email:</b> to sign you in, recover your account, and show your team who made each change.</>,
      <><b>Your password:</b> only as a scrambled copy that cannot be read back.</>,
      <><b>Your business details:</b> its name, contact, address, hours, prices and photos, so we can check it and show it to customers.</>,
      <><b>Your payout details:</b> the M-Pesa number, till or bank account where you are paid. On your team, only the owner can see or change them.</>,
      <><b>Payments:</b> amounts, times, method, the M-Pesa number used, and fees, for receipts, refunds and records. Card details go straight to Paystack. WashOut never sees them.</>,
      <><b>Bookings and walk-ins:</b> customer names, phone numbers, vehicle registrations, services and times, so the car wash can do the work and keep its records.</>,
      <><b>Reviews and favourites:</b> the stars and words customers give a car wash, shown publicly with their first name and the first letter of their next name, and the car washes they saved. Only they see what they saved.</>,
      <><b>Your activity:</b> a record of important changes, and the internet address and browser used to sign in, to keep accounts secure and settle problems.</>]} />],
    ['Why we are allowed to use it', <p>We use this information to provide the service you signed up for, to keep it secure, to meet legal duties, and where you have agreed. We do not sell personal information.</p>],
    ['Who sees it', <List items={['Your team sees what their role needs. For example, wash bay staff do not see customer contacts.', 'Customers see your public listing, not your personal account.', 'WashOut staff see what they need to review businesses and give support.', 'Companies that run parts of WashOut for us: Neon (database and hosting), Cloudflare (website and photos), Paystack (payments), Mobile Sasa (SMS) and Resend (email).', 'When you set a location, the words you search for go to Photon and the map pictures come from OpenFreeMap. We do not send them your name or phone number.', 'The authorities, when the law requires it.']} />],
    ['Where it is kept', <p>Our main database is in Frankfurt, Germany. Some of the companies above may handle information in other countries. This means your information leaves Kenya.</p>],
    ['How long we keep it', <><p>We keep your information while your account is open. You can delete the account yourself under Your account. We then remove your name, phone number, email, password, saved vehicles, favourites, the words in your reviews and payout details.</p><p>Some records stay: past bookings and payments, with the vehicle registration but not the customer's name or number, the stars from reviews without a name, a history of important changes, and a closed business's own listing. If a closed business had bookings, its listed phone number stays with them so past customers can still reach it.</p></>],
    ['Cookies', <p>We use one sign-in cookie, which keeps you signed in for up to 30 days. Your browser also remembers which business and location you last opened. We do not use advertising or tracking cookies.</p>],
    ['Your rights', <><p>Under Kenya's Data Protection Act, 2019 you can ask to see your information, correct it, have it deleted, or object to how it is used. We may need to keep some records where the law requires it.</p><p><Contact /> We will check that the request comes from you. If you are not happy with our answer, you can complain to the Office of the Data Protection Commissioner in Kenya.</p></>],
    ['Changes to this notice', <p>The date at the top shows the latest version. We will tell you about important changes before they apply.</p>],
  ]} />
);
