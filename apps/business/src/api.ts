export class ApiError extends Error {
  code: string; status: number; fields: Record<string, string>; details: any;
  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}, details?: unknown) {
    super(message); this.status = status; this.code = code; this.fields = fields; this.details = details;
  }
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

// Kept in memory only. The refresh token sits in a cookie that page scripts cannot read.
let access: string | null = null;
let onSignedOut = () => {};
export const setAccess = (token: string | null) => { access = token; };
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };

async function send(method: string, path: string, body?: unknown): Promise<any> {
  const file = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`/v1${path}`, {
      method, credentials: 'same-origin', signal: AbortSignal.timeout(file ? 60_000 : 20_000),
      headers: { 'x-washout-client': 'web', ...(body !== undefined && { 'content-type': file ? body.type : 'application/json' }), ...(access && { authorization: `Bearer ${access}` }) },
      body: body === undefined ? undefined : file ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', "Can't reach WashOut. Check your connection and try again.");
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* a proxy's own error page */ }
  if (res.ok) return json;
  const e = json?.error;
  if (!e) throw new ApiError(res.status, res.status >= 502 ? 'OFFLINE' : 'SERVER_ERROR', "Can't reach WashOut right now. Please try again.");
  throw new ApiError(res.status, e.code, e.message, e.fields, e.details);
}

// Each refresh token works once, so only one tab may use the shared cookie at a time.
let refreshing: Promise<void> | null = null;
export function refresh(): Promise<void> {
  const run = async () => { access = null; access = (await send('POST', '/auth/refresh', {})).accessToken; };
  refreshing ??= Promise.resolve(navigator.locks ? navigator.locks.request('washout-refresh', run) : run()).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  try {
    return await send(method, path, body);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    try {
      await refresh();
    } catch (r) {
      if (r instanceof ApiError && r.status === 401) onSignedOut();
      throw r;
    }
    return send(method, path, body);
  }
}
export const get = <T = any>(path: string) => api<T>('GET', path);
