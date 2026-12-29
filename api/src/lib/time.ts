// Kenya uses UTC+3 all year, with no daylight saving.
const OFFSET_MS = 3 * 60 * 60 * 1000;
export const MINUTE = 60_000;

export const nairobiDate = (d: Date) => new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
export const nairobiInstant = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00+03:00`);
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const formatNairobi = (d: Date) =>
  new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
