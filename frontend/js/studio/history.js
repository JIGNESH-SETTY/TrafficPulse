function renderHistory() {
  const search = $('search')?.value || '';
  $('history').innerHTML =
    `<div class="pagehead"><h1>Simulation history</h1>${button('compare', 'Compare (' + selected.length + '/2)', 'btn primary', 'id="compare"')}</div>
    <div class="panel"><div class="panelhead"><input type="search" id="search" aria-label="Search runs" placeholder="Search by method or URL" value="${escapeHTML(search)}">
    <span class="sub">Select two runs to compare</span></div>
    <div class="table-scroll"><table><thead><tr><th></th><th>Endpoint</th><th>Status</th><th>Load</th><th>Avg. RPS</th><th>P95</th><th>Error rate</th><th></th></tr></thead>
    <tbody id="run-list"></tbody></table></div><div id="no-matches" class="empty" hidden>No runs match this search.</div></div>`;
  $('search').oninput = historyRows;
  historyRows();
}
function historyRows() {
  const query = $('search').value.toLowerCase();
  $('compare').textContent = 'Compare (' + selected.length + '/2)';
  $('compare').disabled = selected.length !== 2;
  $('run-list').innerHTML = runs
    .map((r, i) => {
      const c = r.config,
        title = c.method + ' ' + c.url.split('?')[0];
      if (!title.toLowerCase().includes(query)) return '';
      const checked = selected.includes(r.id);
      return `<tr><td><input type="checkbox" aria-label="Compare run ${i + 1}" data-run="${i}" ${checked ? 'checked' : selected.length === 2 ? 'disabled' : ''}></td>
      <td>${button('view', escapeHTML(title), 'link', 'data-index="' + i + '"')}<span class="sub">${timestamp(r.start)}${r.example ? ' · Sample' : ''}</span></td>
      <td>${runStatus(r)}</td><td>${c.users} users · ${r.elapsed}s<span class="sub">${c.pattern === 'spike' ? 'Instant spike' : 'Linear ramp-up'}</span></td>
      <td>${fmt(r.avg)}</td><td>${r.p95} ms</td><td>${percent(rate(r))}</td>
      <td>${button('rerun', icon('play') + 'Re-run', 'btn small', 'data-index="' + i + '"')}</td></tr>`;
    })
    .join('');
  $('no-matches').hidden = $('run-list').children.length > 0;
}
$('history').addEventListener('change', (e) => {
  if (!e.target.hasAttribute('data-run')) return;
  const id = runs[e.target.dataset.run].id;
  if (e.target.checked) selected.push(id);
  else selected = selected.filter((x) => x !== id);
  historyRows();
  document
    .querySelector('[data-run="' + e.target.dataset.run + '"]')
    ?.focus({ preventScroll: true });
});
function compare() {
  const [a, b] = runs.filter((r) => selected.includes(r.id)).sort((r, s) => r.start - s.start);
  if (!a || !b) return;
  const rows = [
    ['Total requests', 'total', '', 0],
    ['Avg. RPS', 'avg', '', 1],
    ['Peak RPS', 'peak', '', 1],
    ['P50', 'p50', ' ms', -1],
    ['P95', 'p95', ' ms', -1],
    ['P99', 'p99', ' ms', -1],
    ['Max', 'max', ' ms', -1],
    ['Error rate', 'rate', '%', -1],
    ['2xx', '0', '', 0],
    ['4xx', '1', '', -1],
    ['5xx', '2', '', -1],
    ['Timeouts', '3', '', -1],
  ];
  const number = (r, k) => (k === 'rate' ? Number(rate(r).toFixed(2)) : (r[k] ?? r.codes[k]));
  const describe = (r, tag) =>
    `<div><h3>${tag} · ${timestamp(r.start)}</h3><p class="sub" style="overflow-wrap:anywhere">${r.config.method} ${escapeHTML(r.config.url.split('?')[0])} · ${r.config.users} users · ${r.elapsed}s · ${r.config.pattern === 'spike' ? 'Instant spike' : 'Linear ramp-up'}</p></div>`;
  showDialog(
    'Compare runs',
    describe(a, 'Earlier') +
      describe(b, 'Later') +
      `<div class="table-scroll"><table><thead><tr><th>Metric</th><th>Earlier</th><th>Later</th><th>Change</th></tr></thead><tbody>` +
      rows
        .map(([title, key, u, direction]) => {
          const x = number(a, key),
            y = number(b, key),
            diff = Number((y - x).toFixed(2)),
            good = diff * direction;
          return `<tr><td>${title}</td><td>${fmt(x)}${u}</td><td>${fmt(y)}${u}</td><td class="delta ${good > 0 ? 'good-text' : good < 0 ? 'bad-text' : ''}">${diff > 0 ? '+' : ''}${fmt(diff)}${u === '%' ? ' pp' : u}</td></tr>`;
        })
        .join('') +
      '</tbody></table></div>',
    null,
    null,
    true
  );
}
