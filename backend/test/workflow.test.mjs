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
  const database = localDatabase('.trafficpulse/test', 55440);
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
  const profile = { target: 'orders', duration: 5, users: 2, maxRps: 5, pattern: 'spike' };
  const key = randomUUID();
  const run = (job) =>
    execute(
      job,
      fixture.address().port,
      () => heartbeat(pool, job),
      (...args) => publish(pool, job, ...args)
    );

  await t.test('rejects unapproved input and excessive rates', async () => {
    for (const bad of [
      { url: 'https://example.com' },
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
    assert.equal(stopped.summary.pending, 0);
  });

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
