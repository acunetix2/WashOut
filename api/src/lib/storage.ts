import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AwsClient } from 'aws4fetch';

/** Public pictures, such as car wash photos. The database keeps only the key, so moving storage changes no data. */
export interface Storage {
  url(key: string): string;
  put(key: string, body: Uint8Array<ArrayBuffer>, contentType: string): Promise<void>;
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
};

export interface R2Options { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; publicUrl: string; endpoint?: string }
export function r2Storage(o: R2Options): Storage {
  const client = new AwsClient({ accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey, service: 's3', region: 'auto' });
  const base = `${o.endpoint ?? `https://${o.accountId}.r2.cloudflarestorage.com`}/${o.bucket}`;
  return {
    url: (key) => `${o.publicUrl.replace(/\/$/, '')}/${key}`,
    async put(key, body, contentType) {
      const res = await client.fetch(`${base}/${safe(key)}`, {
        method: 'PUT', body, headers: { 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' }, signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`R2 refused the upload (${res.status})`);
    },
  };
}
