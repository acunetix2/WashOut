/** How a day is celebrated. Good Friday is marked with words only. */
type Party = 'fireworks' | 'flag' | 'leaves' | 'stars' | 'moon' | 'petals' | 'paper';
export interface Holiday { name: string; greeting: string; party?: Party }

// The same days as apps/customer/lib/data/holidays.dart. Change both together.
const FIXED: Record<string, Holiday> = {
  '1-1': { name: "New Year's Day", greeting: 'Happy New Year', party: 'fireworks' },
  '5-1': { name: 'Labour Day', greeting: 'Happy Labour Day', party: 'paper' },
  '6-1': { name: 'Madaraka Day', greeting: 'Happy Madaraka Day', party: 'flag' },
  '10-10': { name: 'Mazingira Day', greeting: 'Happy Mazingira Day', party: 'leaves' },
  '10-20': { name: 'Mashujaa Day', greeting: 'Happy Mashujaa Day', party: 'flag' },
  '12-12': { name: 'Jamhuri Day', greeting: 'Happy Jamhuri Day', party: 'flag' },
  '12-25': { name: 'Christmas Day', greeting: 'Merry Christmas', party: 'stars' },
  '12-26': { name: 'Boxing Day', greeting: 'Happy Boxing Day', party: 'stars' },
};
const DAY = 86_400_000;

/** Easter Sunday in the Gregorian calendar (the Meeus method). */
function easter(y: number): number {
  const f = Math.floor, a = y % 19, b = f(y / 100), c = y % 100, d = f(b / 4), e = b % 4, g = f((b - f((b + 8) / 25) + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * f(c / 4) - h - (c % 4)) % 7, m = f((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(y, f(n / 31) - 1, (n % 31) + 1);
}
/** Month and day in the calculated Islamic calendar. The moon can move the real day by one. */
function islamic(day: number): [number, number] {
  let n = Math.round((day - Date.UTC(622, 6, 19)) / DAY) % 10631, year = 1, month = 1;
  const leap = (y: number) => (11 * y + 14) % 30 < 11, length = (m: number) => (m % 2 || (m === 12 && leap(year)) ? 30 : 29);
  while (n >= (leap(year) ? 355 : 354)) { n -= leap(year) ? 355 : 354; year++; }
  while (n >= length(month)) { n -= length(month); month++; }
  return [month, n + 1];
}
/** `day` is like 2027-12-12. */
export function holidayOn(day: string): Holiday | null {
  const at = Date.parse(`${day}T00:00:00Z`), d = new Date(at), fixed = FIXED[`${d.getUTCMonth() + 1}-${d.getUTCDate()}`];
  if (fixed) return fixed;
  const after = Math.round((at - easter(d.getUTCFullYear())) / DAY);
  if (after === -2) return { name: 'Good Friday', greeting: 'Have a peaceful Good Friday' };
  if (after === 0 || after === 1) return { name: after ? 'Easter Monday' : 'Easter Sunday', greeting: 'Happy Easter', party: 'petals' };
  const [m, n] = islamic(at);
  if (m === 10 && n <= 2) return { name: 'Idd-ul-Fitr', greeting: 'Idd Mubarak', party: 'moon' };
  return m === 12 && (n === 10 || n === 11) ? { name: 'Idd-ul-Azha', greeting: 'Idd Mubarak', party: 'moon' } : null;
}
export const nairobiDay = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
