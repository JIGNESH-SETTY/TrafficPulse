const element = (id) => document.getElementById(id);
const display = (value, unit = '') => (value == null ? '—' : value + unit);
const seconds = (ms) => (ms / 1000).toFixed(2) + 's';
const timestamp = (date) => new Date(date).toLocaleString();

const label = (profile) => (profile.method ?? 'GET') + ' ' + (profile.url ?? '/' + profile.target);

export function showHistory(rows, selected) {
  const container = element('live-history');
  if (!rows.length) {
    container.innerHTML = '<p class="empty">Run your first test to see measured results here.</p>';
    return;
  }
  const body = rows
    .map((run) => {
      const { profile, summary } = run;
      return `<tr class="${run.id === selected ? 'selected' : ''}">
      <td><button class="link" data-report="${run.id}">${escapeHTML(label(profile))}</button>
      <span class="sub">${timestamp(run.created_at)}</span></td>
      <td>${run.status}${run.evaluation ? (run.evaluation.passed ? '<span class="met">Targets met</span>' : '<span class="missed">Targets missed</span>') : ''}</td><td>${profile.users} VU · ${profile.pattern} · ${profile.duration}s</td>
      <td>${display(summary?.rps)}</td><td>${display(summary?.p95, ' ms')}</td>
      <td>${display(summary?.errorRate, '%')}</td>
      <td><div class="actions"><button class="btn small" data-reuse="${run.id}">Use profile</button>
      ${selected !== run.id && summary ? `<button class="btn small" data-compare="${run.id}">Compare</button>` : ''}</div></td></tr>`;
    })
    .join('');
  container.innerHTML = `<table><thead><tr><th>Endpoint</th><th>Status</th><th>Profile</th>
    <th>Avg RPS</th><th>P95</th><th>Errors</th><th>Setup</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function showChart(run) {
  const key = element('live-series').value;
  const ceiling = Math.max(1, Math.ceil(Math.max(...run.samples.map((s) => s[key])) * 1.1));
  const duration = Math.max(run.profile.duration * 1000, run.summary?.elapsedMs || 0);
  const axis = Array.from({ length: 5 }, (_, i) => {
    const y = 12 + i * 41;
    return `<path d="M48 ${y} H884" stroke="var(--grid)" />
      <text x="40" y="${y + 4}" text-anchor="end">${Number(((ceiling * (4 - i)) / 4).toFixed(2))}</text>
      <text x="${48 + i * 209}" y="198" text-anchor="middle">${Number(((duration * i) / 4000).toFixed(2))}s</text>`;
  }).join('');
  let path = '',
    connected = false;
  const points = run.samples
    .map((sample) => {
      const value = sample[key];
      if (value === null) {
        connected = false;
        return '';
      }
      const x = 48 + (836 * sample.elapsedMs) / duration;
      const y = 176 - (164 * value) / ceiling;
      path += (connected ? ' L' : ' M') + x + ' ' + y;
      connected = true;
      return `<circle cx="${x}" cy="${y}" r="4" fill="var(--blue)">
      <title>${seconds(sample.elapsedMs)} · ${value} ${key === 'rps' ? 'req/s' : 'ms'}</title></circle>`;
    })
    .join('');
  element('live-chart').innerHTML =
    `<svg viewBox="0 0 920 206" role="img" aria-label="Measured ${key} by elapsed time">
    ${axis}<path d="${path}" fill="none" stroke="var(--blue)" stroke-width="2"/>${points}</svg>`;
}

export function showReport(run) {
  const { profile, summary } = run;
  element('live-report').hidden = false;
  element('report-title').textContent = label(profile) + ' · ' + run.status;
  element('report-profile').textContent = [
    timestamp(run.created_at),
    profile.users + ' VU',
    profile.pattern,
    profile.maxRps + ' starts/s',
    profile.duration + 's planned',
    seconds(summary?.elapsedMs ?? 0) + ' elapsed',
    run.failure,
  ]
    .filter(Boolean)
    .join(' · ');
  const grade = element('grade');
  grade.hidden = !run.evaluation;
  if (run.evaluation) {
    const { passed, checks } = run.evaluation;
    grade.innerHTML =
      (passed
        ? '<strong class="met">Targets met</strong>'
        : '<strong class="missed">Targets missed</strong>') +
      checks
        .map(
          (c) =>
            `<span class="${c.passed ? 'met' : 'missed'}">${c.name} ≤ ${c.limit} ${c.unit} · ${c.actual === null ? 'No data' : c.passed ? 'Pass' : 'Miss'}</span>`
        )
        .join('');
  }
  const stats = [
    ['Finished', summary?.finished],
    ['Avg. throughput', summary?.rps, ' req/s'],
    ['P95 latency', summary?.p95, ' ms'],
    ['Error rate', summary?.errorRate, '%'],
  ];
  element('live-metrics').innerHTML = stats
    .map(
      ([name, value, unit]) =>
        `<div class="metric panel"><div class="metric-label">${name}</div>
      <div class="value">${display(value)} <span class="unit">${unit ?? ''}</span></div></div>`
    )
    .join('');
  showChart(run);
  element('outcomes').textContent = summary
    ? [
        ...Object.entries(summary.codes).map(([code, n]) => code + ' × ' + n),
        summary.pending + ' pending',
        summary.cancelled + ' cancelled',
        'P50 ' + display(summary.p50, ' ms'),
        'P99 ' + display(summary.p99, ' ms'),
        'Max ' + display(summary.max, ' ms'),
      ].join('   ·   ')
    : 'Waiting for the first sample…';
  element('live-windows').innerHTML =
    `<table><thead><tr><th>Elapsed</th><th>Users</th><th>Finished</th>
    <th>Failures</th><th>RPS</th><th>P50</th><th>P95</th><th>P99</th></tr></thead>
    <tbody>${run.samples
      .map(
        (s) => `<tr><td>${seconds(s.elapsedMs)}</td><td>${s.users}</td>
    <td>${s.finished}</td><td>${s.failed}</td><td>${s.rps}</td><td>${display(s.p50, ' ms')}</td>
    <td>${display(s.p95, ' ms')}</td><td>${display(s.p99, ' ms')}</td></tr>`
      )
      .join('')}</tbody></table>`;
}

export function download(run, format) {
  const fields = [
    'seq',
    'elapsedMs',
    'widthMs',
    'users',
    'finished',
    'failed',
    'cancelled',
    'rps',
    'p50',
    'p95',
    'p99',
    'max',
  ];
  const csv = [
    'mode,' + fields.join(','),
    ...run.samples.map((s) => 'live,' + fields.map((k) => s[k]).join(',')),
  ];
  const content = format === 'csv' ? csv.join('\r\n') : JSON.stringify(run, null, 2);
  const blob = new Blob([content], { type: format === 'csv' ? 'text/csv' : 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'trafficpulse-live-' + run.id + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Use the shared application dialog to compare the selected report with another row.
export function compareReports(current, other) {
  const [first, last] = [current, other].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const description = (
    run
  ) => `<p><strong>${escapeHTML(label(run.profile))}</strong> · ${timestamp(run.created_at)}
    · ${run.profile.users} VU · ${run.profile.pattern} · ${run.profile.maxRps} starts/s
    · ${run.profile.duration}s · ${run.status}</p>`;
  const different = JSON.stringify(first.profile) !== JSON.stringify(last.profile);
  const partial = [first, last].some((run) => run.status !== 'completed');
  const warning =
    different || partial
      ? '<p class="notice">Different settings or partial results. Check both profiles before interpreting changes.</p>'
      : '';
  const rows = [
    ['Finished', 'finished', ''],
    ['Average RPS', 'rps', ''],
    ['P95', 'p95', ' ms'],
    ['Error rate', 'errorRate', '%'],
  ];
  const table = rows
    .map(([name, key, unit]) => {
      const a = first.summary?.[key],
        b = last.summary?.[key];
      const change =
        a == null || b == null
          ? '—'
          : display(Number((b - a).toFixed(2)), unit === '%' ? ' pp' : unit);
      return `<tr><td>${name}</td><td>${display(a, unit)}</td><td>${display(b, unit)}</td><td>${change}</td></tr>`;
    })
    .join('');
  showDialog(
    'Compare live tests',
    description(first) +
      description(last) +
      warning +
      `<div class="table-scroll"><table><thead><tr><th>Metric</th><th>Earlier</th><th>Later</th><th>Change</th></tr></thead>
     <tbody>${table}</tbody></table></div>`,
    null,
    null,
    true
  );
}
