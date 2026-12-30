/**
 * Serves the portal and passes /v1 to the API, so both share one address and the sign-in cookie stays on it.
 * The API sees Cloudflare's address for these calls, so the real one is sent along with a secret that proves it came from here.
 */
interface Env { ASSETS: { fetch(req: Request): Promise<Response> }; API_ORIGIN: string; PROXY_SECRET: string }

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/v1/')) return env.ASSETS.fetch(req);
    const headers = new Headers(req.headers);
    headers.set('x-washout-proxy', env.PROXY_SECRET);
    headers.set('x-washout-client-ip', req.headers.get('cf-connecting-ip') ?? '');
    try {
      return await fetch(env.API_ORIGIN + url.pathname + url.search, { method: req.method, headers, body: req.body, redirect: 'manual' });
    } catch {
      return Response.json({ error: { code: 'OFFLINE', message: "Can't reach WashOut right now. Please try again." } }, { status: 502 });
    }
  },
};
