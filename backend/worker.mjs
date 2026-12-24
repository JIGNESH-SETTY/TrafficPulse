import { setTimeout as sleep } from 'node:timers/promises';
import { connect, claim, heartbeat, publish, recover, fail } from './database/runs.mjs';
import { execute } from './runner/execute.mjs';

const pool = connect(process.env.DATABASE_URL);
const port = Number(process.env.FIXTURE_PORT);
let closing = false;
process.on('disconnect', () => {
  closing = true;
});
process.on('SIGINT', () => {
  closing = true;
});
process.on('SIGTERM', () => {
  closing = true;
});
pool.on('error', (error) => console.error('Worker connection:', error.message));

let lastSignal = 0;
function signalReady() {
  if (process.connected && Date.now() - lastSignal >= 1000) {
    process.send('ready');
    lastSignal = Date.now();
  }
}

while (!closing) {
  let job;
  try {
    await recover(pool);
    job = await claim(pool);
    signalReady();
    if (!job) {
      await sleep(300);
      continue;
    }
    await execute(
      job,
      port,
      async () => {
        if (closing) throw new Error('Shutting down');
        const state = await heartbeat(pool, job);
        signalReady();
        return state;
      },
      (point, summary, done) => publish(pool, job, point, summary, done)
    );
  } catch (error) {
    console.error('Worker:', error.message);
    if (job) await fail(pool, job).catch(() => {}); // Lease recovery handles database outages.
    await sleep(1000);
  }
}
await pool.end();
