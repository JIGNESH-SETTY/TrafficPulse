import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluation } from '../runner/checks.mjs';

test('targets are inclusive, use precise error rate and skip incomplete data', () => {
  const run = {
    profile: { limits: { p95: 300, errorRate: 5 } },
    summary: { p95: 300, failed: 1, finished: 20 },
    status: 'completed',
  };
  assert.equal(evaluation(run).passed, true);
  run.summary.p95 = null;
  assert.equal(evaluation(run).passed, false);
  run.summary.p95 = 50;
  run.profile.limits.errorRate = 33.33;
  run.summary.finished = 3;
  assert.equal(evaluation(run).passed, false);
  assert.equal(evaluation({ ...run, status: 'stopped' }), null);
  assert.equal(evaluation({ ...run, profile: {} }), null);
});
