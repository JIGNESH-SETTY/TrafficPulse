import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { configure } from '../runner/templates.mjs';
import { measure } from '../runner/client.mjs';
import { profileSchema } from '../runner/profiles.mjs';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('operator templates bind credentials and JSON to one workspace, URL and method', async (t) => {
  const workspace = randomUUID(),
    file = join(tmpdir(), workspace + '.json');
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    seen.push([
      req.method,
      req.url,
      req.headers.authorization,
      req.headers['x-api-key'],
      req.headers['x-test'],
      body,
    ]);
    res.end('ok');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await unlink(file);
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/books';
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const item = {
      workspace,
      url,
      method,
      bearer: 'dummy',
      apiKey: 'example',
      headers: { 'X-Test': 'yes' },
      query: { page: '2' },
      json: method === 'GET' ? undefined : { id: 1 },
    };
    await writeFile(file, JSON.stringify({ sample: item }));
    const profile = {
      target: 'custom',
      url,
      method,
      template: 'sample',
      users: 1,
      maxRps: 1,
      duration: 5,
      pattern: 'spike',
      authorized: true,
    };
    if (method !== 'GET') assert.equal(profileSchema.safeParse(profile).success, false);
    const valid = profileSchema.parse({ ...profile, confirmedWrite: true });
    const endpoint = { url: new URL(url), address: '127.0.0.1' };
    await assert.rejects(configure(endpoint, valid, randomUUID(), file));
    assert.equal(
      await measure(
        await configure(endpoint, valid, workspace, file),
        1,
        new AbortController().signal
      ),
      200
    );
    assert.deepEqual(seen.at(-1), [
      method,
      '/books?page=2',
      'Bearer dummy',
      'example',
      'yes',
      JSON.stringify(item.json) ?? '',
    ]);
  }
});
