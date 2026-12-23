/* Pure demo engine. There is no network transport in this frontend. */
const Simulation = (() => {
  const defaults = {
    url: 'https://api.example.com/v1/products',
    method: 'GET',
    body: '',
    headers: [
      ['Accept', 'application/json'],
      ['Content-Type', 'application/json'],
    ],
    users: 100,
    duration: 60,
    pattern: 'spike',
  };

  function inspect(value) {
    if (!value.trim()) return { error: 'Enter a public HTTP or HTTPS URL.' };
    let url;
    try {
      url = new URL(value);
    } catch {
      return { error: 'Enter a URL including https:// or http://.' };
    }
    if (!/^https?:\/\/[^/]/i.test(value) || url.username || url.password || url.hash)
      return { error: 'Use HTTP or HTTPS without credentials or fragments.' };
    const host = url.hostname.replace(/\.$/, '');
    const blocked = { error: 'Local, private and reserved addresses are blocked.' };
    if (host.startsWith('[')) {
      // Only accept ordinary global unicast literals for this demo.
      if (!/^\[[23][0-9a-f]{3}:/.test(host) || /^\[(2001:(0|db8|10|2):|2002:)/.test(host))
        return blocked;
    } else if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b, c] = host.split('.').map(Number);
      if (
        [0, 10, 127].includes(a) ||
        a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
        (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
        (a === 203 && b === 0 && c === 113)
      )
        return blocked;
    } else {
      if (
        !host.includes('.') ||
        /(^|\.)(localhost|local|internal|home|lan|invalid|arpa|onion)$/.test(host)
      )
        return blocked;
      if (
        host.length > 253 ||
        host.split('.').some((s) => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(s))
      )
        return { error: 'Enter a valid public hostname.' };
    }
    return { host };
  }

  function create(config, seed, start = Date.now()) {
    return {
      config: structuredClone(config),
      id: start.toString(36) + '-' + seed,
      start,
      seed,
      status: 'Running',
      samples: [],
      total: 0,
      failed: 0,
      codes: [0, 0, 0, 0],
      errors: [],
      elapsed: 0,
      peak: 0,
      avg: 0,
      p50: 0,
      p95: 0,
      p99: 0,
      max: 0,
    };
  }
  function random(seed) {
    let n = seed | 0;
    return () => {
      n = (Math.imul(n, 1664525) + 1013904223) | 0;
      return (n >>> 0) / 4294967296;
    };
  }
  function sample(run) {
    const { config, seed, samples } = run;
    const i = samples.length + 1,
      elapsed = i / 2,
      progress = elapsed / config.duration;
    const rand = random(seed * 13579 + i * 119347);
    const phase = seed % 9;
    const users =
      config.pattern === 'spike'
        ? config.users
        : Math.ceil((config.users * i) / (2 * config.duration));
    const surge = (x) => Math.exp(-(((progress - x) * 42) ** 2));
    const pressure = Math.max(0, users - 145) / 355;
    const capacity = (users * (12.55 + ((seed % 7) - 3) * 0.32)) / (1 + pressure * 1.25);
    const wave =
      0.085 * Math.sin(i * 0.237 + phase) + 0.029 * Math.sin(i * 0.8) + 0.054 * Math.sin(i * 0.119);
    const speed = Math.max(
      0.2,
      1 + wave + (rand() - 0.5) * 0.115 - 0.12 * surge(0.38) - 0.16 * surge(0.74)
    );
    const count = Math.max(
      1,
      Math.round(
        capacity * speed * 0.5 * Math.min(1, 0.19 + i * (config.duration >= 30 ? 0.088 : 0.21))
      )
    );
    const rps = count * 2;
    const stress =
      1 +
      0.12 * Math.sin(i * 0.39 + phase) +
      0.06 * Math.sin(i * 0.9) +
      (rand() - 0.5) * 0.26 +
      0.52 * surge(0.24) +
      0.81 * surge(0.55) +
      0.57 * surge(0.84);
    const latency = Math.round((91 + users * 0.59 + 310 * pressure + phase * 2) * stress);
    const p50 = Math.round(latency * 0.44),
      p95 = Math.max(p50 + 1, latency);
    const p99 = Math.round(p95 * (1.37 + rand() * 0.29)),
      max = Math.round(p99 * (1.55 + rand() * 1.35));
    const failed = Math.min(
      count,
      Math.floor(count * (0.001 + rand() ** 3 * 0.012 + pressure * 0.098) * stress + rand())
    );
    const errors = [0, 0, 0];
    for (let e = 0; e < failed; e++) {
      const n = rand(),
        type = n < 0.66 ? 0 : n < 0.93 ? 1 : 2;
      errors[type]++;
      if (e >= failed - 24) {
        const [code, message] = [
          ['429', 'Too many requests'],
          rand() < 0.5 ? ['503', 'Service unavailable'] : ['502', 'Bad gateway'],
          ['Timeout', 'Connection timed out'],
        ][type];
        run.errors.unshift({
          code,
          message,
          time: run.start + Math.round(elapsed * 1000 - ((failed - e - 1) * 500) / failed),
        });
      }
    }
    run.errors.length = Math.min(run.errors.length, 24);
    const point = {
      elapsed,
      users,
      rps,
      p50,
      p95,
      p99,
      max,
      failed,
      count,
      rate: (failed / count) * 100,
    };
    samples.push(point);
    run.elapsed = elapsed;
    run.total += count;
    run.failed += failed;
    run.codes[0] += count - failed;
    errors.forEach((num, k) => (run.codes[k + 1] += num));
    run.avg = Math.round(run.total / elapsed);
    run.peak = Math.max(run.peak, rps);
    run.max = Math.max(run.max, max);
    // The simulated run uses request-weighted latency estimates.
    for (const key of ['p50', 'p95', 'p99']) {
      run[key] = Math.round(samples.reduce((sum, s) => sum + s[key] * s.count, 0) / run.total);
    }
    if (elapsed >= config.duration) run.status = 'Completed';
    return point;
  }
  function examples() {
    const now = Date.now();
    return [
      [defaults, 9, 4],
      [
        {
          ...defaults,
          method: 'POST',
          url: 'https://api.example.com/v1/orders',
          users: 250,
          duration: 30,
          pattern: 'ramp',
          body: '{"event":"order.created"}',
        },
        28,
        53,
      ],
      [defaults, 40, 190],
      [
        { ...defaults, url: 'https://api.example.com/products', users: 50, duration: 120 },
        31,
        1580,
      ],
    ].map(([config, seed, minutes]) => {
      const r = create(config, seed, now - minutes * 60000);
      while (r.status === 'Running') sample(r);
      r.example = true;
      return r;
    });
  }
  return { defaults, inspect, create, sample, examples };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Simulation;
