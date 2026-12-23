/* An open request owns its draft, last reset point and displayed report. */
const templates = [
  ['Commerce API', 'List products', 'GET', 'products'],
  ['Commerce API', 'Create order', 'POST', 'orders'],
  ['Commerce API', 'Get cart', 'GET', 'cart'],
  ['Commerce API', 'Remove item', 'DELETE', 'cart/items/1'],
  ['Auth service', 'Start session', 'POST', 'sessions'],
  ['Auth service', 'Get profile', 'GET', 'profile'],
  ['Webhooks', 'Order created', 'POST', 'webhook'],
  ['Webhooks', 'Payment received', 'POST', 'events/payments'],
].map(([group, name, method, path], i) => ({
  id: 'sample-' + i,
  group,
  name,
  config: {
    ...Simulation.defaults,
    method,
    url: 'https://api.example.com/v1/' + path,
    body: method === 'POST' ? '{"event":"example"}' : '',
    users: i === 1 ? 250 : 100,
    pattern: i === 1 ? 'ramp' : 'spike',
    duration: i === 1 ? 30 : 60,
  },
}));
const groups = data?.groups ?? ['Commerce API', 'Auth service', 'Webhooks'];
if (data?.version !== 2) {
  saved.forEach((s, i) => {
    s.id = 'saved-' + i;
    s.group = 'My tests';
  });
  if (saved.length) groups.push('My tests');
  saved = [...templates, ...saved];
}
let keyNo = 0,
  active = 0,
  pane = 'profile',
  work = [],
  expandedGroups = new Set([groups[0]]);
const uuid = () => Date.now().toString(36) + '-' + ++keyNo;
const entry = () => work[active];
const badge = (method) =>
  '<b class="method ' + method + '">' + (method === 'DELETE' ? 'DEL' : method) + '</b>';
function makeTab(request, report) {
  return {
    ...request,
    base: structuredClone(request.config),
    config: structuredClone(request.config),
    report,
    pane: 'profile',
  };
}
function capture() {
  if (!draft || !entry()) return;
  Object.assign(entry(), { config: draft, base, report: current, pane, tab });
}
function paintTabs() {
  if (!entry()) return;
  const e = entry();
  $('title').textContent = e.name;
  $('collection-name').textContent = e.group || 'Workspace';
  $('open-tabs').innerHTML = work
    .map((item, i) => {
      const method = i === active ? draft.method : item.config.method;
      return (
        '<div class="open ' +
        (i === active && screen === 'studio' ? 'active' : '') +
        '">' +
        button(
          'tab',
          badge(method) + '<span>' + escapeHTML(item.name) + '</span>',
          '',
          'data-index="' + i + '"'
        ) +
        button(
          'close-tab',
          icon('close'),
          'iconbtn',
          'aria-label="Close ' + escapeHTML(item.name) + '" data-index="' + i + '"'
        ) +
        '</div>'
      );
    })
    .join('');
  $('open-tabs').children[active]?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}
function collections() {
  $('collections').innerHTML = groups
    .map((name, index) => {
      const items = saved
        .map((item, i) =>
          item.group === name
            ? '<div class="saved-row">' +
              button(
                'open',
                badge(item.config.method) + '<span>' + escapeHTML(item.name) + '</span>',
                'item ' + (item.id === entry()?.id && screen === 'studio' ? 'current' : ''),
                'data-index="' + i + '"'
              ) +
              button(
                'remove-request',
                icon('delete'),
                'iconbtn remove',
                'aria-label="Delete ' +
                  escapeHTML(item.name) +
                  '" title="Delete saved test" data-index="' +
                  i +
                  '"'
              ) +
              '</div>'
            : ''
        )
        .join('');
      return (
        '<details class="tree" data-group="' +
        index +
        '" ' +
        (expandedGroups.has(name) ? 'open' : '') +
        '><summary>' +
        icon('down') +
        icon('folder') +
        '<span>' +
        escapeHTML(name) +
        '</span></summary><div class="tree-items">' +
        (items ||
          button('in-folder', icon('plus') + 'New test', 'item', 'data-index="' + index + '"')) +
        '</div></details>'
      );
    })
    .join('');
  for (const node of all('.tree'))
    node.ontoggle = () => {
      if (!node.isConnected) return;
      const key = groups[node.dataset.group];
      if (node.open) expandedGroups.add(key);
      else expandedGroups.delete(key);
    };
}
function activate(i) {
  active = i;
  const e = entry();
  expandedGroups.add(e.group);
  loadConfig(e.config);
  base = structuredClone(e.base);
  current = e.report || Simulation.create(draft, 0);
  if (!e.report) current.status = 'Ready';
  tab = e.tab || 'summary';
  setPane(e.pane || 'profile');
  Charts.hide();
  document.body.classList.remove('menu-open');
  studio();
}
function pick(i) {
  if (i === active) {
    studio();
    return;
  }
  if (!guard()) return;
  capture();
  activate(i);
}
function openRequest(item, report) {
  if (!guard()) return;
  capture();
  const pos = work.findIndex((t) => t.id === item.id);
  if (pos !== -1) {
    activate(pos);
    return;
  }
  work.push(makeTab(item, report));
  activate(work.length - 1);
}
function newRequest(group = '') {
  if (!guard()) return;
  openRequest({
    name: 'Untitled test',
    id: uuid(),
    group,
    config: { ...Simulation.defaults, url: '', users: 10, headers: [], duration: 30 },
  });
  $('url').focus();
}
function closeRequest(i) {
  if (!guard()) return;
  capture();
  const t = work[i];
  function close() {
    work.splice(i, 1);
    if (!work.length) {
      draft = null;
      newRequest();
      return;
    }
    activate(Math.min(work.length - 1, active - (i < active ? 1 : 0)));
  }
  const original = saved.find((s) => s.id === t.id);
  if (
    JSON.stringify(original?.config || t.base) !== JSON.stringify(t.config) ||
    (original && original.name !== t.name) ||
    (!original && !t.report?.total && t.config.url)
  ) {
    showDialog(
      'Close request?',
      '<p>Unsaved changes to ' + escapeHTML(t.name) + ' will be lost.</p>',
      () => {
        modal.close();
        close();
      },
      'Discard changes',
      false,
      'danger'
    );
  } else close();
}
function collectionDialog() {
  showDialog(
    'New collection',
    '<label>Collection name<input id="group-name" maxlength="40" placeholder="Billing API" autofocus></label>',
    () => {
      const name = $('group-name').value.trim();
      if (!name || groups.some((g) => g.toLowerCase() === name.toLowerCase()))
        return problem('Choose a unique collection name.');
      groups.push(name);
      expandedGroups.add(name);
      persist();
      collections();
      modal.close();
    },
    'Create collection'
  );
}
function rename() {
  showDialog(
    'Rename request',
    '<label>Request name<input id="nickname" maxlength="60" autofocus value="' +
      escapeHTML(entry().name) +
      '"></label>',
    () => {
      const name = $('nickname').value.trim();
      if (!name) return problem('Enter a request name.');
      entry().name = name;
      paintTabs();
      modal.close();
    },
    'Rename'
  );
  $('nickname').select();
}
function saveRequest(asCopy = false) {
  if (!guard() || !validate()) return;
  const e = entry(),
    index = saved.findIndex((s) => s.id === e.id);
  const save = (group, name, id) => {
    if (!groups.includes(group)) groups.push(group);
    const value = { group, name, id, config: structuredClone(draft) };
    if (index === -1 || asCopy) saved.push(value);
    else saved[index] = value;
    Object.assign(e, value);
    base = structuredClone(draft);
    capture();
    expandedGroups.add(group);
    persist();
    collections();
    paintTabs();
    notify('Saved to ' + group + '.');
  };
  if (!asCopy && index >= 0) {
    save(e.group, e.name, e.id);
    return;
  }
  showDialog(
    'Save test',
    '<label>Test name<input id="save-name" autofocus maxlength="60" value="' +
      escapeHTML(e.name + (asCopy ? ' copy' : '')) +
      '"></label><label>Collection<div class="selectwrap"><select id="save-group">' +
      [...new Set([...groups, 'My tests'])]
        .map(
          (g) =>
            '<option ' +
            (g === (e.group || 'My tests') ? 'selected' : '') +
            '>' +
            escapeHTML(g) +
            '</option>'
        )
        .join('') +
      '</select>' +
      icon('down') +
      '</div></label><p class="sub">' +
      secretWarning +
      '</p>',
    () => {
      const name = $('save-name').value.trim(),
        group = $('save-group').value;
      if (
        !name ||
        saved.some((s) => s.group === group && s.name.toLowerCase() === name.toLowerCase())
      )
        return problem('Enter a unique name for this collection.');
      save(group, name, asCopy ? uuid() : e.id);
      modal.close();
    },
    'Save test'
  );
}
function fromHistory(i, rerun) {
  if (!guard()) return;
  const run = runs[i],
    config = run.config;
  const item = saved.find((s) => s.config.url === config.url && s.config.method === config.method);
  openRequest(
    {
      id: uuid(),
      group: item?.group || 'History',
      name: run.name || item?.name || 'Run report',
      config,
    },
    run
  );
  if (!rerun) return;
  if (config.redacted || draft.users !== config.users) {
    showDialog(
      'Review configuration',
      '<p>Check the saved fields and current domain limit before starting this run.</p><p class="sub">' +
        secretWarning +
        '</p>'
    );
    return;
  }
  start();
}
