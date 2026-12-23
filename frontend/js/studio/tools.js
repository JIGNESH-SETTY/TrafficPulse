// An oscilloscope-like mesh shifts during the simulated run.
function drawWave(t) {
  const paths = [];
  for (let i = 0; i < 26; i++) {
    let d = '';
    for (let x = -3; x < 251; x += 3) {
      const a = x / 246,
        u = i / 25;
      const y =
        53 +
        Math.sin(a * 6.3 + u * 2 + t * 0.3) * 14 +
        (8 + 18 * Math.sin(a * Math.PI)) * Math.sin(a * 10.6 + u * 1.8 + t * 0.38) +
        (u - 0.5) * 35 * Math.cos(a * 6.3 + t * 0.24);
      d += (x === -3 ? 'M' : 'L') + x + ' ' + y.toFixed(1);
    }
    paths.push(
      '<path d="' +
        d +
        '" stroke="url(#mesh)" stroke-width=".85" fill="none" opacity="' +
        (0.25 + i * 0.022) +
        '"/>'
    );
  }
  $('wave').innerHTML =
    '<defs><linearGradient id="mesh"><stop stop-color="var(--accent)" stop-opacity=".16"/><stop offset=".42" stop-color="var(--accent)"/><stop offset=".73" stop-color="#60ffa8" stop-opacity=".8"/><stop offset="1" stop-color="#18bf79" stop-opacity=".1"/></linearGradient></defs>' +
    paths.join('');
}
function quickCompare() {
  const choices = runs.filter((r) => r.id !== current.id);
  showDialog(
    'Compare with another run',
    '<p class="sub">Current result · ' +
      escapeHTML(current.config.method + ' ' + current.config.url.split('?')[0]) +
      '</p><div id="commands">' +
      choices
        .map((r) =>
          button(
            'compare-to',
            badge(r.config.method) +
              '<span>' +
              escapeHTML(r.config.url.split('?')[0]) +
              '<span class="sub">' +
              timestamp(r.start) +
              ' · ' +
              r.config.users +
              ' users · ' +
              r.elapsed +
              's</span></span>',
            'command',
            'data-index="' + runs.indexOf(r) + '"'
          )
        )
        .join('') +
      '</div>',
    null,
    null,
    true
  );
}
function shareCard() {
  if (!current.total) return;
  const snapshot = structuredClone(current);
  showDialog(
    'Share results',
    '<canvas id="card" class="card-preview" aria-label="Anonymous simulated load test report"></canvas>' +
      '<p class="sub">Only the simulated metrics and load profile are included. The URL, test name, headers and body stay private.</p>' +
      '<div class="share-actions">' +
      button('copy-caption', icon('copy') + 'Copy caption') +
      button('png', icon('download') + 'Save PNG', 'btn primary') +
      '</div>',
    null,
    null,
    true
  );
  ResultCard.draw($('card'), snapshot);
  modal.querySelector('[data-action="copy-caption"]').onclick = async (e) => {
    const caption = ResultCard.caption(snapshot);
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(caption);
      btn.innerHTML = icon('check') + 'Copied';
    } catch {
      let box = $('caption');
      if (!box) {
        box = document.createElement('textarea');
        box.id = 'caption';
        btn.parentElement.before(box);
      }
      box.value = caption;
      box.select();
    }
  };
  modal.querySelector('[data-action="png"]').onclick = () => {
    const a = document.createElement('a');
    a.download = 'TrafficPulse-results.png';
    a.href = $('card').toDataURL('image/png');
    a.click();
  };
}
const shortcuts = [
  ['Quick find', 'Ctrl K'],
  ['New test', 'Ctrl Shift L'],
  ['Run or stop a test', 'Ctrl Enter'],
  ['Save request', 'Ctrl S'],
  ['Toggle sidebar', 'Ctrl B'],
  ['Close dialog or chart', 'Esc'],
];
function showKeys() {
  showDialog(
    'Keyboard shortcuts',
    '<div class="shortcut-list">' +
      shortcuts
        .map(([label, key]) => '<div class="row">' + label + '<kbd>' + key + '</kbd></div>')
        .join('') +
      '</div>'
  );
}
function quickFind() {
  showDialog(
    'Quick find',
    '<input type="search" autofocus id="find" aria-label="Quick find" placeholder="Find a request or action…" autocomplete="off"><div id="commands"></div>'
  );
  const items = [
    ['New test', 'plus', () => newRequest()],
    ['Live tests', 'activity', () => (location.hash = 'live')],
    ['Simulation history', 'history', () => (location.hash = 'history')],
    ['Demo domains', 'globe', () => (location.hash = 'domains')],
    ['Toggle theme', 'sun', () => actions.theme()],
    ['New collection', 'folder', collectionDialog],
    ['Keyboard shortcuts', 'keyboard', showKeys],
    ...saved.map((s) => [
      s.name,
      s.config.method,
      () => openRequest(s),
      s.group,
      s.config.url.split('?')[0],
    ]),
  ];
  let results = [],
    hot = 0;
  function choose(i) {
    if (results[i]) {
      modal.close();
      results[i][2]();
    }
  }
  function highlight() {
    all('.command').forEach((node, i) => node.classList.toggle('hot', i === hot));
    $('commands').children[hot]?.scrollIntoView({ block: 'nearest' });
  }
  function match() {
    const value = $('find').value.trim().toLowerCase();
    results = items.filter(([name, key, , group, url]) =>
      [name, key, group, url].join(' ').toLowerCase().includes(value)
    );
    hot = 0;
    $('commands').innerHTML =
      results
        .map(([name, key, , group], i) =>
          button(
            'choose',
            (group ? badge(key) : icon(key)) +
              escapeHTML(name) +
              (group ? '<span class="sub">' + escapeHTML(group) + '</span>' : ''),
            'command',
            'data-index="' + i + '"'
          )
        )
        .join('') || '<div class="empty">No matches.</div>';
    highlight();
  }
  $('find').oninput = match;
  $('find').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(hot);
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && results.length) {
      e.preventDefault();
      hot = (hot + (e.key === 'ArrowUp' ? -1 : 1) + results.length) % results.length;
      highlight();
    }
  };
  $('commands').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) choose(Number(b.dataset.index));
  };
  match();
}
