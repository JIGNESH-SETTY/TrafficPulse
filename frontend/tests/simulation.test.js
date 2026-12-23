const test = require('node:test');
const assert = require('node:assert/strict');
const simulation = require('../js/simulation');

test('rejects malformed, non-HTTP and local targets', () => {
  const blocked = [
    'bad input',
    'ftp://example.org',
    'https://name:pw@example.com',
    'https://localhost',
    'http://localhost.:8000',
    'http://127.0.0.1',
    'https://10.3.2.1',
    'http://172.16.55.8',
    'http://192.168.0.1',
    'http://169.254.1.1',
    'http://[::1]',
    'https://[fc00::1]',
  ];
  for (const target of blocked) assert.ok(simulation.inspect(target).error, target);
  assert.equal(simulation.inspect('https://API.example.com/orders?q=1').host, 'api.example.com');
});

for (const pattern of ['spike', 'ramp']) {
  for (const duration of [10, 30, 60, 120]) {
    test(pattern + ' · ' + duration + ' seconds', () => {
      for (const users of [1, 20, 100, 500]) {
        const config = { ...simulation.defaults, users, duration, pattern };
        const run = simulation.create(config, 39);
        let lastUsers = 0;
        for (let i = 1; i <= duration * 2; i++) {
          assert.equal(run.status, 'Running');
          const point = simulation.sample(run);
          assert.equal(run.elapsed, i / 2);
          assert.ok(point.users >= lastUsers && point.users <= users);
          if (pattern === 'spike') assert.equal(point.users, users);
          if (pattern === 'ramp')
            assert.equal(point.users, Math.ceil((users * i) / (duration * 2)));
          lastUsers = point.users;
          assert.ok(point.p50 <= point.p95 && point.p95 <= point.p99 && point.p99 <= point.max);
          assert.equal(
            run.codes.reduce((a, b) => a + b),
            run.total
          );
          assert.equal(run.total - run.codes[0], run.failed);
        }
        assert.equal(run.status, 'Completed');
        assert.equal(run.avg, Math.round(run.total / duration));
        assert.equal(run.peak, Math.max(...run.samples.map((p) => p.rps)));
        assert.equal(run.errors.length, Math.min(24, run.failed));
        assert.ok(run.errors.every((e, i, all) => !i || e.time <= all[i - 1].time));
      }
    });
  }
}
test('configurations and samples stay independent', () => {
  const example = simulation.examples()[0];
  const blank = simulation.create(example.config, 1);
  blank.config.headers[0][1] = 'text/plain';
  assert.equal(example.config.headers[0][1], 'application/json');
  assert.equal(blank.samples.length, 0);
  assert.equal(example.samples.length, 120);
});
