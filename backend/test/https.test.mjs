import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:https';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { measure } from '../runner/client.mjs';

test('pinned HTTPS keeps the hostname and verifies the certificate', async (t) => {
  const openssl = ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe'].find(
    (path) => spawnSync(path, ['version'], { stdio: 'ignore' }).status === 0
  );
  if (!openssl || !tls.setDefaultCACertificates) return t.skip('Requires OpenSSL and Node 24');
  const dir = mkdtempSync(join(tmpdir(), 'pulse-tls-'));
  const key = join(dir, 'key.pem'),
    cert = join(dir, 'cert.pem');
  execFileSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=api.example.test',
      '-addext',
      'subjectAltName=DNS:api.example.test',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'pipe' }
  );
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    assert.equal(req.socket.servername, 'api.example.test');
    res.end('ok');
  });
  const original = tls.getCACertificates();
  t.after(() => {
    server.close();
    tls.setDefaultCACertificates(original);
    unlinkSync(key);
    unlinkSync(cert);
    rmdirSync(dir);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = {
    url: new URL('https://api.example.test:' + server.address().port + '/items'),
    address: '127.0.0.1',
  };
  const send = () => measure(endpoint, 1, new AbortController().signal);
  assert.equal(await send(), 'untrusted certificate');
  tls.setDefaultCACertificates([readFileSync(cert, 'utf8')]);
  assert.equal(await send(), 200);
  endpoint.url.hostname = 'other.example.test';
  assert.notEqual(await send(), 200);
});
