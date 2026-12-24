import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { destination, TargetError } from '../runner/destination.mjs';
import { measure } from '../runner/client.mjs';

const custom = (url) => ({ target: 'custom', url });

test('custom GET rejects unsafe URLs before making a request', async () => {
  for (const url of [
    'ftp://localhost:4000/',
    'http://localhost:3000/status',
    'http://127.0.0.1:15439/',
    'http://localhost:4000/?token=abc',
    'http://me:pass@localhost:4000/x',
    'http://localhost:4000/#fragment',
    'http://example.com/',
    'https://10.0.0.1/',
    'http://169.254.169.254/',
    'http://localhost:80/',
  ]) {
    await assert.rejects(destination(custom(url), 5000), TargetError);
  }
});

test('hosted URLs require exact approval and public pinned DNS answers', async () => {
  const target = custom('https://api.example.com/products');
  const deny = {
    approved: async () => false,
    resolve: () => assert.fail('Unexpected DNS request'),
  };
  await assert.rejects(destination(target, 5000, 3000, deny), /approved-urls.local/);
  const policy = { approved: async () => true, resolve: async () => ['8.8.8.8', '192.168.2.1'] };
  policy.challenge = 'a'.repeat(32);
  policy.resolveTxt = async () => [['wrong']];
  await assert.rejects(destination(target, 5000, 3000, policy), /ownership/);
  policy.resolveTxt = async (host) => {
    assert.equal(host, '_trafficpulse.api.example.com');
    return [['trafficpulse=', policy.challenge]];
  };
  await assert.rejects(destination(target, 5000, 3000, policy), /public IPv4/);
  policy.resolve = async () => ['8.8.8.8'];
  const approved = await destination(target, 5000, 3000, policy);
  assert.equal(approved.address, '8.8.8.8');
  assert.equal(approved.url.hostname, 'api.example.com');
});

test('responses stay bounded and redirects are never followed', async (t) => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.url);
    if (req.url === '/redirect') res.writeHead(302, { Location: '/other' }).end();
    else res.end(Buffer.alloc(1024 * 1024 + 1));
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const request = async (path) => {
    const url = 'http://localhost:' + server.address().port + path;
    return measure(await destination(custom(url), 5000), 1, new AbortController().signal);
  };
  assert.equal(await request('/redirect'), 302);
  assert.equal(await request('/large'), 'oversized');
  assert.deepEqual(seen, ['/redirect', '/large']);
});
