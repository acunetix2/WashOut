import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { mobileSasaSms } from '../src/lib/sms.ts';

test('Mobile Sasa gets the sender, number and text; refusals are errors even with HTTP 200', async () => {
  let got: { req: IncomingMessage; body: string } | undefined, count = 0;
  let status = 200, answer = '{"status":true,"responseCode":"0200","message":"Accepted","messageId":"m1"}';
  const server = createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    got = { req, body }; count++;
    res.writeHead(status, { 'content-type': 'application/json' }).end(answer);
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const send = mobileSasaSms({ token: 'secret-token', senderId: 'WASHOUT', endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/send/message` });
  try {
    await send('+254712345678', 'Your WashOut code is 123456.');
    assert.deepEqual([got!.req.method, got!.req.url, got!.req.headers.authorization], ['POST', '/v1/send/message', 'Bearer secret-token']);
    assert.deepEqual(JSON.parse(got!.body), { senderID: 'WASHOUT', phone: '+254712345678', message: 'Your WashOut code is 123456.' });

    answer = '{"status":false,"responseCode":"0402","message":"Insufficient balance"}';
    await assert.rejects(send('+254712345678', 'x'), (e: Error) => /0402.*Insufficient balance/.test(e.message) && !e.message.includes('secret-token'));
    status = 422; answer = '{"status":false,"responseCode":"0422","message":"The Sender ID is Invalid!"}';
    await assert.rejects(send('+254712345678', 'x'), /422/);
    status = 502; answer = '<html>Bad gateway</html>';
    await assert.rejects(send('+254712345678', 'x'), /HTTP 502/);
    assert.equal(count, 4, 'a failed send is not retried');
  } finally { server.close(); server.closeAllConnections(); }
});
