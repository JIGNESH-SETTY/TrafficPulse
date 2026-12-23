import test from 'node:test';
import assert from 'node:assert/strict';
import { sample, summarize } from '../runner/metrics.mjs';
import { userLimit } from '../runner/execute.mjs';

test('percentiles use sorted response durations across the full run', () => {
  const attempts = Array.from({ length: 100 }, (_, index) => ({
    outcome: 200,
    latencyMs: 100 - index,
  }));
  const summary = summarize(attempts, 10000);
  assert.deepEqual([summary.p50, summary.p95, summary.p99, summary.max], [50, 95, 99, 100]);
  assert.equal(summary.rps, 10);
});

test('HTTP failures count toward latency, cancellations and timeouts do not', () => {
  const summary = summarize(
    [
      { outcome: 200, latencyMs: 10 },
      { outcome: 503, latencyMs: 25 },
      { outcome: 'timeout' },
      { outcome: 'cancelled' },
      {},
    ],
    1000
  );
  assert.equal(summary.p95, 25);
  assert.equal(summary.failed, 2);
  assert.equal(summary.errorRate, 66.67);
  assert.equal(summary.finished + summary.pending + summary.cancelled, summary.started);
});

test('empty windows preserve gaps and boundaries are counted once', () => {
  const attempts = [{ outcome: 200, latencyMs: 20, end: 500 }];
  assert.equal(sample(attempts, 1, 0, 500, 1).finished, 1);
  assert.equal(sample(attempts, 2, 500, 1000, 1).p95, null);
  assert.equal(summarize([], 100).errorRate, null);
});

test('a two-user ramp admits its second user halfway through', () => {
  const profile = { users: 2, duration: 10, pattern: 'ramp' };
  assert.equal(userLimit(profile, 4999), 1);
  assert.equal(userLimit(profile, 5000), 2);
  assert.equal(userLimit({ ...profile, pattern: 'spike' }, 0), 2);
});
