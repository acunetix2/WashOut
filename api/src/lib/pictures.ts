import { randomUUID } from 'node:crypto';
import express, { type Request } from 'express';
import type { Deps } from './context.ts';
import { ApiError } from './errors.ts';

export const pictureBody = (limit: string) => express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit });
/** What the file really is, whatever it claims to be. */
function kindOf(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length < 100) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
/** Checks the upload before anything is counted or saved. */
export function pictureOf(req: Request) {
  const kind = Buffer.isBuffer(req.body) ? kindOf(req.body) : null;
  if (!kind) throw new ApiError(400, 'BAD_PHOTO', 'Choose a JPG, PNG or WebP photo.');
  return { kind, body: new Uint8Array(req.body as Buffer) };
}
/** Names cannot be guessed, so a picture is only found through its link. */
export async function savePicture(deps: Deps, folder: string, p: ReturnType<typeof pictureOf>) {
  const key = `${folder}/${randomUUID()}.${p.kind}`;
  await deps.storage.put(key, p.body, p.kind === 'jpg' ? 'image/jpeg' : `image/${p.kind}`);
  return key;
}
/** Runs after the database has let go of the picture, so a failure only leaves an unused file behind. */
export async function dropPictures(deps: Deps, keys: (string | null | undefined)[]) {
  await Promise.all(keys.filter((k): k is string => !!k).map((k) => deps.storage.remove(k).catch((e) => { if (!deps.quiet) console.error('picture not removed', e instanceof Error ? e.message : e); })));
}
