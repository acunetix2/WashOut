import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { codeMail, render } from '../src/lib/emailTemplate.ts';
import { resendEmail } from '../src/lib/email.ts';

test('Resend gets the sender, address and text; refusals are errors without the key', async () => {
  let got: { req: IncomingMessage; body: string } | undefined, count = 0, status = 200, answer = '{"id":"e1"}';
  const server = createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    got = { req, body }; count++;
    res.writeHead(status, { 'content-type': 'application/json' }).end(answer);
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const send = resendEmail({ apiKey: 're_secret', from: 'WashOut <hello@example.com>', endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/emails` });
  try {
    await send('asha@example.com', 'Your WashOut code', 'Your WashOut code is 123456.', '<p>123456</p>');
    assert.deepEqual([got!.req.method, got!.req.url, got!.req.headers.authorization], ['POST', '/emails', 'Bearer re_secret']);
    assert.deepEqual(JSON.parse(got!.body), { from: 'WashOut <hello@example.com>', to: ['asha@example.com'], subject: 'Your WashOut code', text: 'Your WashOut code is 123456.', html: '<p>123456</p>' });
    status = 403; answer = '{"name":"validation_error","message":"The example.com domain is not verified."}';
    await assert.rejects(send('asha@example.com', 'x', 'x'), (e: Error) => /403.*not verified/.test(e.message) && !e.message.includes('re_secret'));
    status = 502; answer = '<html>';
    await assert.rejects(send('asha@example.com', 'x', 'x'), /HTTP 502/);
    assert.equal(count, 3, 'a failed send is not retried');
  } finally { server.close(); server.closeAllConnections(); }
});

test('emails carry the code in both versions and cannot be filled with someone else\'s HTML', () => {
  const m = render(codeMail('forget-password', '042917', 5), { to: '<img src=x>@example.com', supportPhone: '0700000000', year: 2027 });
  assert.equal(m.subject, 'Reset your WashOut password');
  for (const body of [m.text, m.html]) assert.ok(body.includes('042917') && body.includes('0700000000') && body.includes('5 minutes'));
  assert.ok(!m.html.includes('<img src=x>'));
});
