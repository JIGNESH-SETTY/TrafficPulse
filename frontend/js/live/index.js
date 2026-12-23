import { listTargets, listRuns, readRun, startRun, stopRun } from './api.js';
import { compareReports, showReport, showChart, showHistory, download } from './report.js';

const element = (id) => document.getElementById(id);
const form = element('live-form');
const submit = element('live-submit');
const message = element('live-message');
const endpoint = form.elements.target;
const active = (run) => ['queued', 'running', 'stopping'].includes(run?.status);
let targets = [],
  history = [],
  current,
  timer,
  loading = false,
  retry;

function controls() {
  const busy = active(current);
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

function describeTarget() {
  element('target-info').textContent =
    targets.find((t) => t.id === endpoint.value)?.description ?? '';
}
endpoint.onchange = describeTarget;

function useProfile(profile) {
  for (const [key, value] of Object.entries(profile)) form.elements[key].value = value;
  describeTarget();
}

function display(run) {
  current = run;
  showReport(run);
  const index = history.findIndex((row) => row.id === run.id);
  if (index === -1) history.unshift(run);
  else history[index] = run;
  showHistory(history, run.id);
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
    message.textContent = error.message + ' Use Refresh to reconnect.';
    if (error.status === 401 || error.status === 404) current = null;
  } finally {
    loading = false;
    controls();
    if (location.hash === '#live' && active(current)) {
      timer = setTimeout(() => update(async () => display(await readRun(current.id))), 600);
    }
  }
}

async function refresh() {
  targets = await listTargets();
  const previous = endpoint.value;
  endpoint.replaceChildren(
    ...targets.map((t) => new Option('GET ' + t.path + ' · ' + t.name, t.id))
  );
  if (previous) endpoint.value = previous;
  describeTarget();
  history = await listRuns();
  element('older-live').hidden = history.length < 20;
  if (history.length) {
    display(await readRun(history[0].id));
    if (active(current)) useProfile(current.profile);
  } else {
    current = null;
    element('live-report').hidden = true;
    showHistory(history);
  }
}

form.onsubmit = (event) => {
  event.preventDefault();
  const profile = Object.fromEntries(new FormData(form));
  update(async () => {
    if (active(current)) {
      display(await stopRun(current.id));
      return;
    }
    for (const key of ['users', 'duration', 'maxRps']) profile[key] = Number(profile[key]);
    const payload = JSON.stringify(profile);
    if (retry?.payload !== payload) retry = { payload, key: crypto.randomUUID() };
    const created = await startRun(profile, retry.key);
    retry = null;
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
    showHistory(history, current?.id);
  });

function navigate() {
  clearTimeout(timer);
  if (location.hash === '#live') update(refresh);
}
window.addEventListener('hashchange', navigate);
navigate();
