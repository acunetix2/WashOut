import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { localStorage, r2Storage } from '../src/lib/storage.ts';

test('R2 uploads are signed, go to the bucket, and report refusals; links use our own domain', async () => {
  let got: { req: IncomingMessage; body: string } | undefined, status = 200;
  const server = createServer(async (req, res) => { let body = ''; for await (const c of req) body += c; got = { req, body }; res.writeHead(status).end(); }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const r2 = r2Storage({ accountId: 'a', accessKeyId: 'key', secretAccessKey: 'secret-value', bucket: 'washout', publicUrl: 'https://media.example.com/', endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  try {
    await r2.put('providers/p1.jpg', new Uint8Array(Buffer.from('photo')), 'image/jpeg');
    assert.deepEqual([got!.req.method, got!.req.url, got!.body, got!.req.headers['content-type']], ['PUT', '/washout/providers/p1.jpg', 'photo', 'image/jpeg']);
    assert.match(got!.req.headers.authorization!, /^AWS4-HMAC-SHA256 Credential=key\/\d{8}\/auto\/s3\/aws4_request/);
    assert.ok(!JSON.stringify(got!.req.headers).includes('secret-value'));
    await r2.put('people/a/1.jpg', new Uint8Array(1), 'image/jpeg'); assert.equal(got!.req.headers['cache-control'], 'public, max-age=86400');
    await r2.remove('people/a/1.jpg'); assert.deepEqual([got!.req.method, got!.req.url], ['DELETE', '/washout/people/a/1.jpg']);
    status = 404; await r2.remove('people/a/1.jpg');
    status = 403; await assert.rejects(r2.remove('people/a/1.jpg'), /403/);
    await assert.rejects(r2.put('providers/p1.jpg', new Uint8Array(1), 'image/jpeg'), /403/);
    assert.equal(r2.url('providers/p1.jpg'), 'https://media.example.com/providers/p1.jpg');
  } finally { server.close(); server.closeAllConnections(); }
});
test('storage keys cannot leave their folder', async () => {
  for (const key of ['../x.jpg', '/etc/x.jpg', 'a/../../x.jpg', 'x']) await assert.rejects(localStorage.put(key, new Uint8Array(1), 'image/jpeg'), /bad storage key/);
});
