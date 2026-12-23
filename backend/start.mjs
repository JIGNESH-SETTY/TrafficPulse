import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createApp } from './api.mjs';
import { createFixture } from './fixture.mjs';
import { localDatabase } from './database/local.mjs';
import { connect, migrate } from './database/runs.mjs';

const port = Number(process.env.PORT || 3030);
const api = createServer();
const fixture = createFixture();
let worker,
  pool,
  local,
  closing = false;

async function shutdown() {
  if (closing) return;
  closing = true;
  api.close();
  if (worker?.connected) {
    worker.disconnect();
    await once(worker, 'exit');
  }
  fixture.close();
  await pool?.end();
  local?.stop();
}

async function start() {
  // Reserve the app port before opening the managed database.
  api.listen(port, '127.0.0.1');
  await once(api, 'listening');
  if (!process.env.DATABASE_URL) local = localDatabase();
  const url = process.env.DATABASE_URL || local.url;
  pool = connect(url);
  pool.on('error', (error) => console.error('API connection:', error.message));
  await migrate(pool);
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  const env = { ...process.env, DATABASE_URL: url, FIXTURE_PORT: String(fixture.address().port) };
  worker = fork(new URL('./worker.mjs', import.meta.url), [], { env });
  worker.once('exit', () => {
    if (!closing) {
      console.error('Worker exited. Restart TrafficPulse.');
      process.exitCode = 1;
      shutdown();
    }
  });
  api.on('request', createApp(pool));
  console.log('TrafficPulse ready at http://127.0.0.1:' + port);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
start().catch(async (error) => {
  console.error('Startup failed:', error.message);
  process.exitCode = 1;
  await shutdown();
});
