import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../api.mjs';

test('hosted custom runs require the configured account and same origin', async (t) => {
  const owner = randomUUID();
  const identity = { id: owner, username: null };
  const pool = { query: async () => ({ rows: [identity] }) };
  process.env.PULSE_HOSTED = '1';
  process.env.PULSE_OWNER_ID = owner;
  const { createServer } = await import('node:http');
  const server = createServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  process.env.RENDER_EXTERNAL_URL = 'https://' + host;
  server.on('request', createApp(pool));
  const submit = async (origin = process.env.RENDER_EXTERNAL_URL) =>
    fetch('http://' + host + '/api/v1/runs', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({
        target: 'custom',
        url: 'https://127.0.0.2/',
        users: 1,
        duration: 5,
        pattern: 'spike',
        maxRps: 1,
        authorized: true,
      }),
    });
  assert.equal((await submit()).status, 403);
  identity.username = 'demo';
  identity.id = randomUUID();
  assert.equal((await submit()).status, 403);
  identity.id = owner;
  assert.equal((await submit('https://other.example')).status, 403);
  // Only the owner reaches destination validation, which still blocks private IPs.
  assert.equal((await submit()).status, 422);
});
