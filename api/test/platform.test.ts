import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { toFetch } from '../src/lib/fetchHandler.ts';
import { rateLimit } from '../src/lib/rateLimit.ts';
import { startApi } from './helper.ts';

test('rate limits count parallel tries, say how long to wait, and start again after the window', async () => {
  const api = await startApi();
  const tries = await Promise.allSettled(Array.from({ length: 12 }, () => rateLimit(api.deps, 'k', 5, 60)));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 5);
  const no = tries.find((t) => t.status === 'rejected')!.reason;
  assert.equal(no.status, 429);
  assert.ok(no.details.retryAfterSeconds > 50 && no.details.retryAfterSeconds <= 60);
  await rateLimit(api.deps, 'other', 5, 60);
  await api.pool.query(`UPDATE rate_limits SET resets_at = now() - interval '1 second' WHERE key = 'k'`);
  await rateLimit(api.deps, 'k', 5, 60);
  assert.equal((await api.one(`SELECT count FROM rate_limits WHERE key = 'k'`)).count, 1);
});

test('the fetch adapter passes bodies, cookies, addresses and empty replies through', async () => {
  const app = express().set('trust proxy', 1);
  app.post('/echo', express.raw({ type: '*/*', limit: '5mb' }), (req, res) => {
    res.cookie('a', '1').cookie('b', '2').status(201).json({ size: req.body.length, ip: req.ip, q: req.query.q, host: req.headers.host });
  });
  app.get('/empty', (_req, res) => { res.status(204).end(); });
  app.get('/file', (_req, res) => { res.type('image/png').send(Buffer.from([0, 255, 1])); });
  const h = toFetch(app);
  try {
    const r = await h.fetch(new Request('https://api.example.com/echo?q=x%20y', { method: 'POST', body: new Uint8Array(3_000_000), headers: { 'content-type': 'image/jpeg', 'x-forwarded-for': '6.6.6.6, 41.90.1.2' } }));
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { size: 3_000_000, ip: '41.90.1.2', q: 'x y', host: 'api.example.com' });
    assert.equal(r.headers.getSetCookie().length, 2);
    assert.equal((await h.fetch(new Request('https://api.example.com/empty'))).status, 204);
    assert.deepEqual([...new Uint8Array(await (await h.fetch(new Request('https://api.example.com/file'))).arrayBuffer())], [0, 255, 1]);
  } finally { h.close(); }
});

test('only the portal Worker, with its secret, can say which address a call came from', async () => {
  const api = await startApi();
  const seen = async (headers: Record<string, string>) => {
    await api.pool.query('DELETE FROM rate_limits');
    await api.call('POST', '/v1/auth/otp/verify', { phone: '0712345678', code: '000000' }, undefined, headers);
    return (await api.one('SELECT key FROM rate_limits')).key as string;
  };
  const ip = { 'x-washout-client-ip': '41.90.1.2' };
  assert.equal(await seen({ ...ip, 'x-washout-proxy': 'p'.repeat(32) }), 'verify-ip:41.90.1.2');
  assert.ok(!(await seen(ip)).includes('41.90.1.2'));
  assert.ok(!(await seen({ ...ip, 'x-washout-proxy': 'x'.repeat(32) })).includes('41.90.1.2'));
});
