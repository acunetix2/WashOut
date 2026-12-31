import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AwsClient } from 'aws4fetch';

/** Public pictures, such as car wash photos. The database keeps only the key, so moving storage changes no data. */
export interface Storage {
  url(key: string): string;
  put(key: string, body: Uint8Array<ArrayBuffer>, contentType: string): Promise<void>;
  /** Removing something that is already gone is fine. */
  remove(key: string): Promise<void>;
}
const safe = (key: string) => {
  if (!/^[\w-]+(\/[\w-]+)*\.[a-z0-9]+$/i.test(key)) throw new Error('bad storage key');
  return key;
};

export const localMedia = fileURLToPath(new URL('../../uploads/public/', import.meta.url));
export const localStorage: Storage = {
  url: (key) => `/media/${key}`,
  async put(key, body) {
    const file = localMedia + safe(key);
    await mkdir(file.slice(0, Math.max(file.lastIndexOf('/'), localMedia.length)), { recursive: true });
    await writeFile(file, body);
  },
  async remove(key) { await rm(localMedia + safe(key), { force: true }); },
};

export interface R2Options { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; publicUrl: string; endpoint?: string }
export function r2Storage(o: R2Options): Storage {
  const client = new AwsClient({ accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey, service: 's3', region: 'auto' });
  const base = `${o.endpoint ?? `https://${o.accountId}.r2.cloudflarestorage.com`}/${o.bucket}`;
  return {
    url: (key) => `${o.publicUrl.replace(/\/$/, '')}/${key}`,
    async put(key, body, contentType) {
      const res = await client.fetch(`${base}/${safe(key)}`, {
        method: 'PUT', body, headers: { 'content-type': contentType, // Pictures of people are kept by browsers for a day only, so a removed one is soon gone everywhere.
          'cache-control': key.startsWith('people/') ? 'public, max-age=86400' : 'public, max-age=31536000, immutable' }, signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`R2 refused the upload (${res.status})`);
    },
    async remove(key) {
      const res = await client.fetch(`${base}/${safe(key)}`, { method: 'DELETE', signal: AbortSignal.timeout(15_000) });
      if (!res.ok && res.status !== 404) throw new Error(`R2 refused the removal (${res.status})`);
    },
  };
}
