import { showAccount } from './account.js';
import { account, health, listTargets, listRuns, readRun, startRun, stopRun } from './api.js';
import { compareReports, showReport, showChart, showHistory, download } from './report.js';

const element = (id) => document.getElementById(id);
const form = element('live-form');
const submit = element('live-submit');
const message = element('live-message');
const endpoint = form.elements.target;
const custom = element('custom-target');
const url = element('live-url');
const consent = element('authorized');
let studioRequest;
url.oninput = () => {
  consent.checked = false;
};
element('studio-live').onclick = () => {
  studioRequest = {
    method: element('method').value,
    template: '',
    url: element('url').value.trim(),
    users: Math.min(2, Math.max(1, Math.floor(Number(element('users').value) || 1))),
    pattern: document.querySelector('[data-pattern][aria-pressed="true"]').dataset.pattern,
    duration: 10,
  };
  location.hash = 'live';
};
const active = (run) => ['queued', 'running', 'stopping'].includes(run?.status);
let targets = [],
  history = [],
  current,
  timer,
  loading = false,
  retry;

function controls() {
  const busy = active(current);
  element('account-open').disabled = busy || loading || !targets.length;
  for (const field of form.querySelectorAll('.limits input')) field.disabled = busy || loading;
  custom.disabled = busy || loading || endpoint.value !== 'custom';
  element('live-settings').disabled = busy || loading;
  submit.disabled = loading || !targets.length || current?.status === 'stopping';
  submit.classList.toggle('danger', busy);
  submit.classList.toggle('primary', !busy);
  submit.textContent =
    current?.status === 'stopping' ? 'Stopping…' : busy ? 'Stop test' : 'Run live test';
  element('refresh-live').disabled = loading;
  element('older-live').disabled = loading;
  element('live-json').disabled = element('live-csv').disabled = busy;
  for (const button of element('live-history').querySelectorAll('button'))
    button.disabled = busy || loading;
}

const method = element('live-method'),
  template = element('live-template'),
  confirmWrite = element('write-confirm');
function writeSettings() {
  const write = method.value !== 'GET';
  element('write-label').hidden = !write;
  confirmWrite.required = template.required = write;
  confirmWrite.checked = consent.checked = false;
}
method.onchange = writeSettings;
url.oninput = template.oninput = writeSettings;
function describeTarget() {
  writeSettings();
  custom.hidden = endpoint.value !== 'custom';
  consent.checked = false;
  controls();
  element('target-info').textContent = custom.hidden
    ? (targets.find((t) => t.id === endpoint.value)?.description ?? '')
    : '1 second timeout · 1 MiB response limit · redirects disabled';
}
endpoint.onchange = describeTarget;

function useProfile(profile) {
  const { limits = { p95: 300, errorRate: 5 }, authorized, ...settings } = profile;
  for (const [key, value] of Object.entries({
    method: 'GET',
    template: '',
    ...settings,
    ...limits,
  }))
    if (form.elements[key]) form.elements[key].value = value;
  describeTarget();
}

function filterHistory() {
  const text = element('filter-text').value.toLowerCase().trim();
  const outcome = element('filter-outcome').value;
  const rows = history.filter((row) => {
    const result = row.evaluation ? (row.evaluation.passed ? 'passed' : 'missed') : row.status;
    return (
      (
        (row.profile.method ?? 'GET').toLowerCase() +
        ' ' +
        (row.profile.url ?? '/' + row.profile.target)
      )
        .toLowerCase()
        .includes(text) &&
      (!outcome || outcome === result)
    );
  });
  element('filter-count').textContent = rows.length + ' of ' + history.length + ' loaded';
  showHistory(rows, current?.id);
  if (!rows.length && history.length)
    element('live-history').innerHTML =
      '<p class="empty">No matching runs. Clear the filters or load more.</p>';
  controls();
}
element('filter-text').oninput = filterHistory;
element('filter-outcome').onchange = filterHistory;

function display(run) {
  current = run;
  showReport(run);
  const index = history.findIndex((row) => row.id === run.id);
  if (index === -1) history.unshift(run);
  else history[index] = run;
  filterHistory();
}

// Only one request cycle is active. A reload discovers ongoing work from PostgreSQL.
async function update(action) {
  if (loading) return;
  clearTimeout(timer);
  loading = true;
  controls();
  message.textContent = '';
  try {
    await action();
  } catch (error) {
    message.textContent =
      error.message + (error.status === 422 ? '' : ' Use Refresh to reconnect.');
    if (error.status === 401 || error.status === 404) {
      clearReports();
    } else if (!error.status || error.status === 503) {
      element('service-status').textContent = 'Service unavailable';
    }
  } finally {
    loading = false;
    controls();
    if (location.hash === '#live' && active(current)) {
      timer = setTimeout(() => update(async () => display(await readRun(current.id))), 600);
    }
  }
}

function clearReports() {
  history = [];
  current = null;
  retry = null;
  element('live-report').hidden = true;
  element('older-live').hidden = true;
  filterHistory();
}

async function refresh() {
  element('service-status').textContent = 'Connecting…';
  targets = await listTargets();
  const identity = await account();
  showAccount(identity);
  element('workspace-id').textContent = 'Workspace ID for templates · ' + identity.workspace;
  const previous = endpoint.value;
  endpoint.replaceChildren(
    ...targets.map((t) => new Option('GET ' + t.path + ' · ' + t.name, t.id)),
    new Option('Custom URL', 'custom')
  );
  if (previous) endpoint.value = previous;
  describeTarget();
  history = await listRuns();
  element('older-live').hidden = history.length < 20;
  if (history.length) {
    display(await readRun(history[0].id));
    if (active(current)) useProfile(current.profile);
  } else {
    clearReports();
  }
  if (studioRequest) {
    if (active(current))
      message.textContent = 'A live run is active. Open your URL again after it finishes.';
    else {
      useProfile({ ...studioRequest, target: 'custom', maxRps: 1 });
      message.textContent =
        'Review the live settings before sending requests. Simulation headers, authentication and body stay in Studio.';
      url.focus();
    }
    studioRequest = null;
  }
  await health();
  element('service-status').textContent = 'Service ready';
}

form.onsubmit = (event) => {
  event.preventDefault();
  const profile = Object.fromEntries(new FormData(form));
  update(async () => {
    if (active(current)) {
      display(await stopRun(current.id));
      return;
    }
    if (profile.target === 'custom') {
      if (!profile.template) delete profile.template;
      if (profile.method !== 'GET') profile.confirmedWrite = confirmWrite.checked;
      profile.authorized = consent.checked;
      profile.url = profile.url.trim();
    }
    for (const key of ['users', 'duration', 'maxRps']) profile[key] = Number(profile[key]);
    profile.limits = { p95: Number(profile.p95), errorRate: Number(profile.errorRate) };
    delete profile.p95;
    delete profile.errorRate;
    const payload = JSON.stringify(profile);
    if (retry?.payload !== payload) retry = { payload, key: crypto.randomUUID() };
    const created = await startRun(profile, retry.key);
    retry = null;
    writeSettings();
    display({ ...created, mode: 'live', samples: [] });
    display(await readRun(created.id));
  });
};

element('live-history').onclick = (event) => {
  const { report, reuse, compare } = event.target.dataset;
  if (compare)
    compareReports(
      current,
      history.find((row) => row.id === compare)
    );
  if (report)
    update(async () => {
      display(await readRun(report));
      element('live-report').scrollIntoView({ block: 'start' });
    });
  if (reuse) {
    useProfile(history.find((run) => run.id === reuse).profile);
    form.scrollIntoView({ block: 'center' });
    message.textContent = 'Profile copied. Run when ready.';
  }
};
element('live-series').onchange = () => showChart(current);
element('live-json').onclick = () => download(current, 'json');
element('live-csv').onclick = () => download(current, 'csv');
element('refresh-live').onclick = () => update(refresh);
element('older-live').onclick = () =>
  update(async () => {
    const more = await listRuns(history.at(-1).id);
    history.push(...more);
    element('older-live').hidden = more.length < 20;
    filterHistory();
  });

window.addEventListener('workspacechanged', () => {
  // Keep unsaved simulation drafts in this tab when an account changes.
  const switchWorkspace = () => {
    if (loading) return setTimeout(switchWorkspace, 50);
    clearTimeout(timer);
    element('filter-text').value = element('filter-outcome').value = '';
    clearReports();
    if (location.hash === '#live') update(refresh);
  };
  switchWorkspace();
});

function navigate() {
  clearTimeout(timer);
  if (location.hash === '#live') update(refresh);
}
window.addEventListener('hashchange', navigate);
navigate();
