import { type IncomingMessage, type RequestListener, createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeStream } from 'node:stream/web';

const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);

/**
 * Lets a host that calls fetch(request) run our Express app. The app listens inside this process only,
 * on 127.0.0.1, so it gets real Node requests and nothing about it has to change.
 */
export function toFetch(app: RequestListener) {
  const server = createServer(app).listen(0, '127.0.0.1');
  const ready = new Promise<number>((ok, no) => {
    server.once('listening', () => ok((server.address() as AddressInfo).port));
    server.once('error', no);
  });
  ready.catch(() => {});
  async function handle(req: Request): Promise<Response> {
    const port = await ready, url = new URL(req.url);
    const headers: Record<string, string> = { host: url.host };
    req.headers.forEach((v, k) => { if (!HOP.has(k)) headers[k] = v; });
    const res = await new Promise<IncomingMessage>((ok, no) => {
      const out = httpRequest({ host: '127.0.0.1', port, method: req.method, path: url.pathname + url.search, headers }, ok);
      out.on('error', no);
      if (!req.body) return void out.end();
      Readable.fromWeb(req.body as NodeStream).on('error', (e) => out.destroy(e)).pipe(out);
    });
    const back = new Headers();
    // Raw headers keep each Set-Cookie separate.
    for (let i = 0; i < res.rawHeaders.length; i += 2) if (!HOP.has(res.rawHeaders[i]!.toLowerCase())) back.append(res.rawHeaders[i]!, res.rawHeaders[i + 1]!);
    const status = res.statusCode!, empty = req.method === 'HEAD' || status === 204 || status === 304;
    if (empty) res.resume();
    return new Response(empty ? null : Readable.toWeb(res) as unknown as ReadableStream, { status, headers: back });
  }
  return {
    fetch: (req: Request) => handle(req).catch((e) => {
      console.error('adapter', e instanceof Error ? e.message : e);
      return Response.json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' } }, { status: 502 });
    }),
    close: () => { server.close(); server.closeAllConnections(); },
  };
}
