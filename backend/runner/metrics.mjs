// At most 50 attempts per run. Keeping individual timings gives exact nearest ranks.
export function summarize(attempts, elapsedMs) {
  const durations = [];
  const codes = {};
  let cancelled = 0,
    failed = 0,
    pending = 0;
  for (const attempt of attempts) {
    if (!attempt.outcome) {
      pending++;
      continue;
    }
    const { outcome, latencyMs } = attempt;
    if (outcome === 'cancelled') {
      cancelled++;
      continue;
    }
    codes[outcome] = (codes[outcome] ?? 0) + 1;
    if (typeof outcome === 'number') durations.push(latencyMs);
    if (typeof outcome !== 'number' || outcome < 200 || outcome >= 300) failed++;
  }
  durations.sort((a, b) => a - b);
  const percentile = (fraction) => durations[Math.ceil(durations.length * fraction) - 1] ?? null;
  const finished = attempts.length - pending - cancelled;
  return {
    elapsedMs,
    started: attempts.length,
    finished,
    failed,
    cancelled,
    pending,
    codes,
    rps: elapsedMs ? Number(((finished * 1000) / elapsedMs).toFixed(2)) : 0,
    errorRate: finished ? Number(((100 * failed) / finished).toFixed(2)) : null,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: percentile(1),
  };
}

export function sample(attempts, seq, from, to, users) {
  const settled = attempts.filter((a) => a.outcome && a.end > from && a.end <= to);
  const metrics = summarize(settled, to - from);
  return {
    seq,
    elapsedMs: to,
    widthMs: to - from,
    users,
    finished: metrics.finished,
    failed: metrics.failed,
    cancelled: metrics.cancelled,
    codes: metrics.codes,
    rps: metrics.rps,
    p50: metrics.p50,
    p95: metrics.p95,
    p99: metrics.p99,
    max: metrics.max,
  };
}
