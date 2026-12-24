// A completed run can miss its performance targets. Partial runs are never graded.
export function evaluation(run) {
  const { summary, profile, status } = run;
  if (status !== 'completed' || !profile.limits || !summary?.finished) return null;
  const { p95, errorRate } = profile.limits;
  const checks = [
    { name: 'P95', actual: summary.p95, limit: p95, unit: 'ms' },
    {
      name: 'Error rate',
      actual: (100 * summary.failed) / summary.finished,
      limit: errorRate,
      unit: '%',
    },
  ];
  return {
    passed: checks.every((c) => c.actual !== null && c.actual <= c.limit),
    checks: checks.map((c) => ({ ...c, passed: c.actual !== null && c.actual <= c.limit })),
  };
}
