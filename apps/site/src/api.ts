export interface Env { ASSETS: { fetch(req: Request): Promise<Response> }; API_ORIGIN: string; RELEASE?: { id: string }; /** Only for trying another day, like 2027-12-12. */ TODAY?: string }
interface Hours { weekday: number; opens: string; closes: string }
export interface Wash {
  id: string; name: string; area: string; address: string; lat: number; lng: number; description: string | null; phone: string | null; fromPriceKes: number | null; kinds: string[]; photoUrls: string[]; hours: Hours[];
  rating?: number | null; reviewCount?: number; amenities?: string[];
}
export interface Service { id: string; kind: string; name: string; inclusions: string; durationMinutes: number; prices: { categoryId: string; priceKes: number }[] }

const ask = async <T>(env: Env, path: string): Promise<T | null> => {
  const r = await fetch(`${env.API_ORIGIN}/v1${path}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
};
export const washes = async (env: Env) => (await ask<{ items: Wash[] }>(env, '/providers'))?.items ?? [];
export const wash = (env: Env, id: string) => ask<Wash & { services: Service[] }>(env, `/providers/${id}`);
export const vehicles = async (env: Env) => new Map(((await ask<{ items: { id: string; name: string }[] }>(env, '/vehicle-categories'))?.items ?? []).map((c) => [c.id, c.name]));
export interface Reviews { total: number; average: number | null; counts: number[]; items: { name: string; stars: number; comment: string | null; reply: string | null; createdAt: string }[] }
export const reviews = (env: Env, id: string) => ask<Reviews>(env, `/providers/${id}/reviews`);
export const support = async (env: Env) => (await ask<{ phone: string | null }>(env, '/support'))?.phone ?? null;

const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'car-wash';
export const areaPath = (area: string) => `/car-washes/${slug(area)}`;
/** The start of the id keeps the address working after a car wash changes its name. */
export const washPath = (w: Wash) => `${areaPath(w.area)}/${slug(w.name)}-${w.id.slice(0, 8)}`;
export const byArea = (all: Wash[]) => [...Map.groupBy(all, (w) => w.area)].sort(([a], [b]) => a.localeCompare(b));
