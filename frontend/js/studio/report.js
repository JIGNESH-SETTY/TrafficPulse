// Report panels
function render() {
  const r = current,
    last = r.samples.at(-1),
    live = r.status === 'Running';
  const metrics = [
    ['Throughput', 'gauge', 'accent', fmt(live && last ? last.rps : r.avg), 'rps'],
    ['P95 latency', 'timer', 'purple', fmt(r.p95), 'ms'],
    ['Total requests', 'layers', 'sky', fmt(r.total)],
    ['Error rate', 'alert', 'red', percent(rate(r))],
  ];
  $('metrics').innerHTML = metrics
    .map(
      ([title, sym, color, value, unit], i) =>
        `<div class="panel metric" style="--color:var(--${color})" title="${i === 0 ? (live ? 'Current' : 'Average') + ' requests per second' : title}"><div class="metric-label">${icon(sym)}${title}</div>
    <div class="reading"><div class="value">${last ? value : '–'}${unit ? `<span class="unit">${unit}</span>` : ''}</div>
    ${Charts.spark(r.samples, i, 'var(--' + color + ')')}</div></div>`
    )
    .join('');
  $('state').innerHTML = runStatus(r);
  $('clock').innerHTML =
    icon('clock') + (live ? r.elapsed.toFixed(1) + ' / ' + r.config.duration : r.elapsed) + 's';
  if (live && last) $('clock').innerHTML += ' · ' + last.users + ' VUs';
  $('config').style.setProperty(
    '--progress',
    live ? (100 * r.elapsed) / r.config.duration + '%' : '0%'
  );
  $('clock').title = r.config.method + ' ' + r.config.url.split('?')[0];
  $('error-count').textContent = fmt(r.failed);
  $('export').disabled = $('share').disabled = !last;
  $('compare-quick').disabled = live || !last || !runs.some((s) => s.id !== r.id);
  $('stop-large').hidden = !live || !$('graph').classList.contains('expanded');
  drawWave(live ? r.elapsed : 0);
  $('export').ariaLabel = 'Export report';
  Charts.render(r);
  renderDetails();
}
function renderDetails() {
  const r = current;
  all('[data-tab]').forEach((el) => el.setAttribute('aria-pressed', el.dataset.tab === tab));
  let html;
  if (tab === 'summary') {
    const entries = [
      ['Success rate', percent(100 - rate(r))],
      ['Peak RPS', r.peak],
      ['P50 latency', r.p50, 'ms'],
      ['P99 latency', r.p99, 'ms'],
      ['Max latency', r.max, 'ms'],
    ];
    html =
      '<div class="stats">' +
      entries
        .map(
          ([name, n, u]) =>
            `<div><label>${name}</label><strong>${r.total ? fmt(n) : '–'}${u ? `<span class="unit">${u}</span>` : ''}</strong></div>`
        )
        .join('') +
      '</div>';
  } else if (tab === 'responses') {
    const colors = ['green', 'warn', 'red', 'purple'];
    html =
      '<div class="distribution">' +
      r.codes
        .map(
          (n, i) =>
            `<i style="width:${r.total ? (100 * n) / r.total : 0}%;--color:var(--${colors[i]})"></i>`
        )
        .join('') +
      '</div>';
    html +=
      '<div class="stats">' +
      ['2xx Success', '4xx Client', '5xx Server', 'Timeouts']
        .map(
          (label, i) =>
            `<div><label><i style="--color:var(--${colors[i]})"></i>${label}</label><strong>${fmt(r.codes[i])}</strong><span class="sub">${r.total ? percent((100 * r.codes[i]) / r.total) : '–'}</span></div>`
        )
        .join('') +
      '</div>';
  } else {
    html = !r.errors.length
      ? '<div class="empty">No failed requests recorded.</div>'
      : `<div class="sub">Latest ${r.errors.length} of ${fmt(r.failed)} failures · Local time</div>
      <div class="table-scroll"><table><thead><tr><th>Time</th><th>Status</th><th>Message</th></tr></thead>
      <tbody>${r.errors.map((e) => `<tr><td class="code">${new Date(e.time).toTimeString().slice(0, 8)}.${String(e.time % 1000).padStart(3, '0')}</td><td>${pill(e.code, 'bad')}</td><td>${escapeHTML(e.message)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const scroll = $('detail').querySelector('.table-scroll')?.scrollTop;
  $('detail').innerHTML = html;
  if (scroll && $('detail').querySelector('.table-scroll'))
    $('detail').querySelector('.table-scroll').scrollTop = scroll;
}
function exportReport() {
  const result = current;
  showDialog(
    'Export report',
    `<p>${escapeHTML(result.config.method + ' ' + result.config.url.split('?')[0])}</p>
    <div class="notice">Includes simulated data only. Headers, URL parameters and request bodies are excluded.</div>
    ${button('json', icon('download') + 'JSON report')}${button('csv', icon('download') + 'CSV time series')}`
  );
}
function download(type) {
  const c = current.config;
  const rows = current.samples;
  if (!rows.length) return;
  const content =
    type === 'json'
      ? JSON.stringify(
          {
            ...current,
            simulation: true,
            config: {
              method: c.method,
              url: c.url.split('?')[0],
              users: c.users,
              duration: c.duration,
              pattern: c.pattern,
            },
          },
          null,
          2
        )
      : [Object.keys(rows[0]).join(','), ...rows.map((s) => Object.values(s).join(','))].join(
          '\r\n'
        );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([content], { type: type === 'json' ? 'application/json' : 'text/csv' })
  );
  a.download = 'trafficpulse-' + current.id + '.' + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  modal.close();
}
function expand() {
  const expanded = $('graph').classList.toggle('expanded');
  $('expand').innerHTML = icon(expanded ? 'close' : 'expand');
  $('expand').ariaLabel = $('expand').title = expanded ? 'Close expanded chart' : 'Expand chart';
  $('stop-large').hidden = !expanded || !running();
  for (const element of all('.topbar,#sidebar,.editor,.resulthead,.metrics,.details'))
    element.inert = expanded;
  $('expand').focus({ preventScroll: true });
}
