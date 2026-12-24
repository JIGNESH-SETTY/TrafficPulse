import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { localDatabase } from '../database/local.mjs';
import { connect, migrate, claim, heartbeat, publish, recover } from '../database/runs.mjs';
import { createApp } from '../api.mjs';
import { createFixture } from '../fixture.mjs';
import { execute } from '../runner/execute.mjs';

test('Express, PostgreSQL and the HTTP fixture', async (t) => {
  const database = localDatabase('.trafficpulse/test', 15440);
  const pool = connect(database.url);
  const server = createApp(pool).listen(0, '127.0.0.1');
  const fixture = createFixture().listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();
    fixture.close();
    await pool.end();
    database.stop();
  });
  await once(server, 'listening');
  await migrate(pool);
  // Only this dedicated test database is cleared.
  await pool.query('TRUNCATE samples, runs, workspaces');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const session = async () =>
    (await fetch(base + '/targets')).headers.get('set-cookie').split(';')[0];
  const cookie = await session();
  const other = await session();
  const get = (route, identity = cookie) => fetch(base + route, { headers: { cookie: identity } });
  const post = (route, body, key = randomUUID(), identity = cookie) =>
    fetch(base + route, {
      method: 'POST',
      headers: { cookie: identity, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
  const profile = {
    limits: { p95: 300, errorRate: 0 },
    target: 'orders',
    duration: 5,
    users: 2,
    maxRps: 5,
    pattern: 'spike',
  };
  const key = randomUUID();
  const run = (job) =>
    execute(
      job,
      fixture.address().port,
      () => heartbeat(pool, job),
      (...args) => publish(pool, job, ...args)
    );

  await t.test(
    'worker readiness and session rotation protect separate live histories',
    async () => {
      assert.equal((await get('/health')).status, 200);
      const credentials = { username: 'demo_user', password: randomUUID() };
      const create = await post('/register', credentials);
      assert.equal(create.status, 200);
      const first = create.headers.get('set-cookie').split(';')[0];
      const queued = await post('/runs', profile, randomUUID(), first);
      const row = await queued.json();
      assert.equal(queued.status, 202);
      assert.equal((await get('/runs/' + row.id)).status, 404);
      await post('/runs/' + row.id + '/stop', {}, randomUUID(), first);
      assert.equal((await post('/login', { ...credentials, password: randomUUID() })).status, 401);
      const login = await post('/login', credentials);
      const second = login.headers.get('set-cookie').split(';')[0];
      assert.equal((await get('/account', first)).status, 401);
      assert.equal((await (await get('/runs', second)).json())[0].id, row.id);
      const replacement = randomUUID();
      const change = await post(
        '/password',
        { password: credentials.password, replacement },
        randomUUID(),
        second
      );
      assert.equal(change.status, 200);
      const renewed = change.headers.get('set-cookie').split(';')[0];
      assert.equal((await get('/runs', second)).status, 401);
      assert.equal((await post('/login', credentials)).status, 401);
      await post('/logout', {}, randomUUID(), renewed);
      assert.equal((await get('/runs', renewed)).status, 401);
      assert.equal((await get('/runs', second)).status, 401);
      assert.deepEqual(await (await get('/runs')).json(), []);
    }
  );

  await t.test('rejects unapproved input and excessive rates', async () => {
    for (const bad of [
      { url: 'https://example.com' },
      { limits: { p95: 0, errorRate: 200 } },
      { users: 3 },
      { maxRps: 6 },
      { duration: 20 },
      { target: 'unknown' },
    ]) {
      assert.equal((await post('/runs', { ...profile, ...bad })).status, 422);
    }
  });
  const responses = await Promise.all([post('/runs', profile, key), post('/runs', profile, key)]);
  const { id } = await responses[0].json();
  const path = '/runs/' + id;
  await t.test('duplicate clicks, concurrent admission and isolation', async () => {
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 202]);
    assert.equal((await responses[1].json()).id, id);
    assert.equal((await post('/runs', profile)).status, 409);
    assert.equal((await get(path, other)).status, 404);
    assert.equal((await post(path + '/stop', {}, randomUUID(), other)).status, 404);
    assert.deepEqual(await (await get('/runs', other)).json(), []);
  });

  await t.test('two claimants, one measured report', async () => {
    const jobs = (await Promise.all([claim(pool), claim(pool)])).filter(Boolean);
    assert.equal(jobs.length, 1);
    await run(jobs[0]);
    const report = await (await get(path)).json();
    assert.equal(report.status, 'completed');
    assert.ok(report.summary.started <= 25 && report.summary.started >= 7);
    assert.equal(report.summary.failed, Math.floor(report.summary.started / 7));
    assert.equal(report.summary.pending, 0);
    assert.equal(report.evaluation.passed, false);
    assert.equal(
      report.samples.reduce((n, s) => n + s.finished, 0),
      report.summary.finished
    );
    assert.equal((await (await post(path + '/stop', {})).json()).status, 'completed');
  });

  await t.test('shipping timeouts are separate from HTTP responses', async () => {
    await post('/runs', { ...profile, target: 'shipping', pattern: 'ramp' });
    const job = await claim(pool);
    await run(job);
    const report = await (await get('/runs/' + job.id)).json();
    const { codes, started, failed, finished } = report.summary;
    assert.equal(report.status, 'completed');
    assert.equal(codes.timeout, Math.floor(started / 4));
    assert.equal(failed, codes.timeout);
    assert.equal(codes[200] + codes.timeout, finished);
    assert.ok(report.samples.some((point) => point.users === 1));
    assert.ok(report.samples.some((point) => point.users === 2));
  });

  await t.test('queued and running jobs can be cancelled', async () => {
    const queued = await (await post('/runs', profile)).json();
    assert.equal((await (await post('/runs/' + queued.id + '/stop', {})).json()).status, 'stopped');
    const active = await (await post('/runs', profile)).json();
    const work = run(await claim(pool));
    await sleep(200);
    await post('/runs/' + active.id + '/stop', {});
    await work;
    const stopped = await (await get('/runs/' + active.id)).json();
    assert.equal(stopped.status, 'stopped');
    assert.equal(stopped.evaluation, null);
    assert.equal(stopped.summary.pending, 0);
  });

  await t.test(
    'a custom URL sends real GETs to a separate API and records the correct result',
    async (t) => {
      const received = [];
      const service = createServer((req, res) => {
        received.push({ method: req.method, path: req.url, attempt: req.headers['x-attempt'] });
        res.writeHead(201).end('ok');
      }).listen(0, '127.0.0.1');
      t.after(() => service.close());
      await once(service, 'listening');
      const url = 'http://localhost:' + service.address().port + '/api/books';
      const custom = { ...profile, target: 'custom', url, maxRps: 1, users: 1 };
      assert.equal((await post('/runs', custom)).status, 422);
      const accepted = await post('/runs', { ...custom, authorized: true });
      assert.equal(accepted.status, 202);
      const created = await accepted.json();
      await run(await claim(pool));
      const result = await (await get('/runs/' + created.id)).json();
      assert.equal(result.profile.url, url);
      assert.equal(result.status, 'completed');
      assert.ok(received.length >= 4 && received.length <= 5);
      assert.equal(result.summary.codes[201], received.length);
      for (const request of received)
        assert.deepEqual(request, { method: 'GET', path: '/api/books', attempt: undefined });
    }
  );

  await t.test('expired workers cannot publish or rerun', async () => {
    await post('/runs', profile);
    const job = await claim(pool);
    await pool.query('UPDATE runs SET lease_until=now() WHERE id=$1', [job.id]);
    await recover(pool);
    await assert.rejects(publish(pool, job, { seq: 1 }, {}, true));
    assert.equal(await claim(pool), undefined);
    assert.equal((await (await get('/runs/' + job.id)).json()).status, 'failed');
  });
});
