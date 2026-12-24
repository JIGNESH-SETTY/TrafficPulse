// Shared button commands, keyboard shortcuts and startup.
const actions = {
  theme: () => {
    const m = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    theme(m);
    write('theme', m);
  },
  demo: () =>
    showDialog(
      'Demo mode',
      '<p>Run a test to see synthetic metrics update every 500 ms. No requests leave this page. Domain verification is simulated.</p><p>History keeps your latest 50 runs in this browser. ' +
        secretWarning +
        '</p><div class="notice">Use example data only. For measured HTTP results, open Live tests in the sidebar.</div>'
    ),
  profile: () =>
    showDialog(
      'Workspace preferences',
      `<label>Avatar initials<input id="initials" maxlength="2" value="${escapeHTML($('avatar').textContent)}"></label><p class="sub">Preferences and saved tests are local to this browser.</p>`,
      () => {
        const initials = $('initials').value.trim().toUpperCase();
        if (!initials) return problem('Enter one or two initials.');
        write('initials', initials);
        $('avatar').textContent = initials;
        modal.close();
      },
      'Save changes'
    ),

  keys: showKeys,
  commands: quickFind,
  collection: collectionDialog,
  menu: () => document.body.classList.toggle(innerWidth <= 960 ? 'menu-open' : 'compact'),
  new: () => newRequest(),
  open: (el, i) => openRequest(saved[i]),
  'in-folder': (el, i) => newRequest(groups[i]),
  tab: (el, i) => pick(i),
  'close-tab': (el, i) => closeRequest(i),
  rename: () => {
    if (guard()) rename();
  },
  'remove-request': (el, i) => {
    const item = saved[i];
    showDialog(
      'Delete saved test?',
      '<p>' +
        escapeHTML(item.name) +
        ' will be removed from ' +
        escapeHTML(item.group) +
        '. Existing reports and open tabs will be kept.</p>',
      () => {
        saved.splice(i, 1);
        persist();
        modal.close();
        collections();
        notify('Saved test removed.');
      },
      'Delete',
      false,
      'danger'
    );
  },
  save: () => saveRequest(false),
  'save-as': () => saveRequest(true),
  reset: () => {
    if (guard()) {
      loadConfig(base);
      paintEditor();
      paintTabs();
      notify('Configuration reset.');
    }
  },
  trust: () => verify(Simulation.inspect(draft.url).host),
  'add-pair': () => {
    $('pairs').insertAdjacentHTML('beforeend', pairRow());
    $('pairs').lastElementChild.firstElementChild.focus();
  },
  'delete-pair': (el) => {
    el.closest('.pair').remove();
    syncRows();
  },
  format: () => {
    try {
      $('raw').value = JSON.stringify(JSON.parse($('raw').value), null, 2);
      draft.body = $('raw').value;
    } catch {
      notify('Enter valid JSON to format it.');
    }
  },
  collapse: () => {
    const hide = ($('controls').hidden = !$('controls').hidden);
    $('collapse').classList.toggle('collapsed', hide);
    $('collapse').ariaLabel = $('collapse').title = hide ? 'Expand editor' : 'Collapse editor';
  },
  close: () => modal.close(),
  end: () => {
    if (running()) finish(true);
  },
  throughput: () => Charts.toggle('throughput'),
  latency: () => Charts.toggle('latency'),
  expand,
  export: exportReport,
  json: () => download('json'),
  csv: () => download('csv'),
  compare,
  'compare-quick': quickCompare,
  'compare-to': (el, i) => {
    const prior = selected;
    selected = [runs[i].id, current.id];
    compare();
    selected = prior;
  },
  share: shareCard,
  view: (el, i) => fromHistory(i, false),
  rerun: (el, i) => fromHistory(i, true),
  domains: () => {
    modal.close();
    location.hash = 'domains';
  },
  'add-domain': domainEditor,
  'use-domain': (el, i) =>
    openRequest({
      name: domains[i],
      id: uuid(),
      group: '',
      config: { ...Simulation.defaults, url: 'https://' + domains[i] + '/' },
    }),
  'remove-domain': (el, i) =>
    showDialog(
      'Remove domain?',
      '<p>' + escapeHTML(domains[i]) + ' will return to the 20-user limit for future tests.</p>',
      () => {
        domains.splice(i, 1);
        persist();
        modal.close();
        renderDomains();
        updateTarget(false, true);
      },
      'Remove',
      false,
      'danger'
    ),
  copy,
};
document.addEventListener('keydown', (e) => {
  if (modal.open || $('account-dialog').open || screen === 'home') return;
  if (e.key === 'Escape') {
    if ($('graph').classList.contains('expanded')) expand();
    document.body.classList.remove('menu-open');
    return;
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if (key === 'enter' && screen === 'studio') {
    e.preventDefault();
    if (!e.repeat) {
      if (running()) finish(true);
      else start();
    }
    return;
  }
  if ($('graph').classList.contains('expanded')) return;
  const action = {
    k: 'commands',
    b: 'menu',
    s: screen === 'studio' ? 'save' : null,
    l: e.shiftKey ? 'new' : null,
  }[key];
  if (action) {
    e.preventDefault();
    actions[action]();
  }
});
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button || button.matches(':disabled')) return;
  const { action, index, pattern, duration, tab: target } = button.dataset;
  if (action) actions[action]?.(button, Number(index));
  if (button.dataset.pane) setPane(button.dataset.pane);
  if (pattern || duration) {
    if (pattern) draft.pattern = pattern;
    else draft.duration = Number(duration);
    if (current.status === 'Ready') {
      current.config.duration = draft.duration;
      render();
    }
    refreshChoices();
  }
  if (target) {
    tab = target;
    renderDetails();
  }
});

document.querySelector('#sidebar').addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (!link) return;
  document.body.classList.remove('menu-open');
  if (link.hash === '#' + screen) {
    e.preventDefault();
    window.scrollTo(0, 0);
  }
});
window.addEventListener('hashchange', () => {
  if ($('graph').classList.contains('expanded')) expand();
  navigate();
});
current = runs[0];
const first = saved.find(
  (s) => s.config.method === current.config.method && s.config.url === current.config.url
);
const initial = {
  id: first?.id || uuid(),
  name: current.name || first?.name || 'Latest run',
  group: first?.group || 'History',
  config: current.config,
};
work = [makeTab(initial, current)];
const second = saved.find((s) => s.id === 'sample-1' && s.id !== initial.id);
if (second)
  work.push(
    makeTab(
      second,
      runs.find(
        (r) => r.config.url === second.config.url && r.config.method === second.config.method
      )
    )
  );
expandedGroups.add(initial.group);
loadConfig(initial.config);
setPane('profile');
navigate();
