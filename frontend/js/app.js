'use strict';

const $ = (id) => document.getElementById(id);
const all = (selector) => Array.from(document.querySelectorAll(selector));
const escapeHTML = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const fmt = (n) => n.toLocaleString('en-US');
const percent = (n) => n.toFixed(2) + '%';
const rate = (run) => (run.total ? (run.failed / run.total) * 100 : 0);
const timestamp = (ms) =>
  new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const symbols = {
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 4v16"/>',
  terminal: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
  edit: '<path d="m5 15 11-11a2.8 2.8 0 0 1 4 4L9 19l-6 2Z M14 6l4 4"/>',
  save: '<path d="M4 3h12l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 1-2ZM8 3v6h8V3M8 21v-7h8v7"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
  users:
    '<circle cx="9" cy="8" r="4"/><path d="M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 4a4 4 0 0 1 0 8m2 2a4 4 0 0 1 4 4v2"/>',
  activity: '<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  compare:
    '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M6 7v9a3 3 0 0 0 3 3h2m-2-2 2 2-2 2m9-4V8a3 3 0 0 0-3-3h-2m2-2-2 2 2 2"/>',
  share:
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m0 11-6.8-4"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  history: '<path d="M3 4v5h5M3.3 9a9 9 0 1 1 .6 8M12 7v5l3.5 2"/>',
  globe:
    '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>',
  flask: '<path d="M9 3h6M10 3v7l-6 9a1.5 1.5 0 0 0 1 2h14a1.5 1.5 0 0 0 1-2l-6-9V3M7 15h10"/>',
  moon: '<path d="M20.8 13.4A9 9 0 0 1 10.6 3.2a9 9 0 1 0 10.2 10.2Z"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1.4 1.4M18.6 18.6 20 20M4 20l1.4-1.4M18.6 5.4 20 4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  folder:
    '<path d="M3 17V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2M3 19l2-8a1.5 1.5 0 0 1 1.5-1h14a1.3 1.3 0 0 1 1.2 1.7l-2 7a2 2 0 0 1-2 1.3H4a1 1 0 0 1-1-1Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sliders:
    '<path d="M3 6h4m4 0h10M3 12h11m4 0h3M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  reset: '<path d="M3 4v6h6M3.3 10a9 9 0 1 1 1.1 7"/>',
  bookmark: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5Z"/>',
  shield:
    '<path d="M12 2c3 2 5 3 8 3v6c0 5-3 8.5-8 11-5-2.5-8-6-8-11V5c3 0 5-1 8-3Z"/><path d="m8.5 11.5 2.3 2.4 4.7-5"/>',
  list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>',
  braces:
    '<path d="M9 3H8a2 2 0 0 0-2 2v4a3 3 0 0 1-3 3 3 3 0 0 1 3 3v4a2 2 0 0 0 2 2h1M15 3h1a2 2 0 0 1 2 2v4a3 3 0 0 0 3 3 3 3 0 0 0-3 3v4a2 2 0 0 1-2 2h-1"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.25"/>',
  play: '<path d="M5 4.5a1.5 1.5 0 0 1 2.2-1.4L20 10.7a1.5 1.5 0 0 1 0 2.6L7.2 21A1.5 1.5 0 0 1 5 19.5Z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor"/>',
  gauge: '<path d="M3.3 18a10 10 0 1 1 17.4 0H3.3ZM12 14l5-6"/><circle cx="12" cy="14" r="1"/>',
  timer: '<circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v3m6 3 2-2m-8 8 3-4"/>',
  check: '<circle cx="12" cy="12" r="9.4"/><path d="m8 12 2.7 2.8 5.5-5.6"/>',
  alert:
    '<path d="M10.4 4.2 2.3 18A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3L13.6 4.2a1.9 1.9 0 0 0-3.2 0ZM12 10v4m0 3v.1"/>',
  clock: '<circle cx="12" cy="12" r="9.4"/><path d="M12 7v5l3.5 2"/>',
  expand:
    '<path d="M3 9V4a1 1 0 0 1 1-1h5M15 3h5a1 1 0 0 1 1 1v5m0 6v5a1 1 0 0 1-1 1h-5m-6 0H4a1 1 0 0 1-1-1v-5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3m4 0-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6m5 4v7m4-7v7"/>',
};
const icon = (name) =>
  `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
all('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('tp.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem('tp.' + key, JSON.stringify(value));
  } catch {
    notify('Storage unavailable. Changes will last until this tab closes.');
  }
}
let messageTimer;
function notify(message) {
  clearTimeout(messageTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  messageTimer = setTimeout(() => ($('toast').hidden = true), 3600);
}
const data = read('data', null);
let runs = data?.runs ?? Simulation.examples(),
  saved = data?.saved ?? [],
  domains = data?.domains ?? ['api.example.com'];
let draft,
  base,
  current,
  interval = null,
  tab = 'summary',
  selected = [],
  screen;
const running = () => interval !== null;
const secretWarning =
  'Custom header values, JSON bodies and URL query strings stay in this tab. Re-enter them after refreshing.';
function redact(config) {
  const safe = structuredClone(config);
  const query = safe.url.search(/[?#]/);
  if (query >= 0) {
    safe.url = safe.url.slice(0, query);
    safe.redacted = true;
  }
  safe.headers = copyHeaders(safe.headers);
  function copyHeaders(headers) {
    return headers.map(([key, v]) => {
      if (['accept', 'content-type'].includes(key.toLowerCase()) && v === 'application/json')
        return [key, v];
      if (v) safe.redacted = true;
      return [key, ''];
    });
  }
  if (safe.body) {
    safe.redacted = true;
    safe.body = '';
  }
  return safe;
}
function persist() {
  const clean = (entry) => ({ ...entry, config: redact(entry.config) });
  write('data', { runs: runs.map(clean), saved: saved.map(clean), domains, groups, version: 2 });
}
function theme(mode) {
  document.documentElement.dataset.theme = mode;
  $('theme').innerHTML = icon(mode === 'dark' ? 'sun' : 'moon');
  $('theme').ariaLabel = $('theme').title =
    'Switch to ' + (mode === 'dark' ? 'light' : 'dark') + ' mode';
}
theme(read('theme', 'dark'));
$('avatar').textContent = read('initials', 'JS');
const modal = $('modal');
function showDialog(title, contents, action, label, wide = false, style = 'primary') {
  modal.className = wide ? 'wide' : '';
  modal.innerHTML = `<form id="dialog-form">
    <div class="dialoghead"><h2 id="modal-title">${escapeHTML(title)}</h2>
      <button type="button" class="iconbtn" aria-label="Close" data-action="close">${icon('close')}</button></div>
    <div class="dialogbody">${contents}<p class="error" id="dialog-error" role="alert" hidden></p></div>
    ${
      action
        ? `<div class="dialogfoot"><button class="btn" data-action="close" type="button">Cancel</button>
      <button class="btn ${style}" type="submit">${label}</button></div>`
        : ''
    }</form>`;
  $('dialog-form').onsubmit = (e) => {
    e.preventDefault();
    if (action) action();
  };
  if (!modal.open) modal.showModal();
  modal.querySelector('[autofocus]')?.focus();
}
function problem(message) {
  $('dialog-error').textContent = message;
  $('dialog-error').hidden = false;
}
modal.addEventListener('click', (e) => {
  if (e.target === modal && !modal.querySelector('input,textarea')) modal.close();
});
const button = (action, text, klass = 'btn', args = '') =>
  `<button type="button" class="${klass}" data-action="${action}" ${args}>${text}</button>`;
const pill = (text, kind = '') => `<span class="pill ${kind}">${escapeHTML(text)}</span>`;
function runStatus(run) {
  const kinds = { Completed: 'good', Running: 'running', Stopped: 'stopped', Ready: '' };
  return pill(run.status, 'dot ' + kinds[run.status]);
}
function guard() {
  if (!running()) return true;
  location.hash = 'studio';
  notify('Stop the current run before loading a new test.');
  return false;
}

// Switch screens without discarding open drafts.
function navigate() {
  const id = location.hash.slice(1);
  const home = !['domains', 'history', 'studio', 'live'].includes(id);
  document.body.classList.toggle('at-home', home);
  document.body.classList.remove('menu-open');
  if (home) {
    screen = 'home';
    document.title = 'TrafficPulse · API load testing';
    const section = ['workflow', 'faq'].includes(id) ? id : 'overview';
    all('.home-nav nav a').forEach((a) => {
      if (a.hash === '#' + section) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (section === 'overview') window.scrollTo(0, 0);
    else $(section).scrollIntoView({ block: 'start' });
    return;
  }
  screen = id;
  for (const name of ['studio', 'domains', 'history', 'live']) $(name).hidden = name !== screen;
  for (const link of all('#sidebar nav a')) {
    if (link.hash === '#' + screen) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title =
    { live: 'Live tests', studio: 'Simulation studio', domains: 'Domains', history: 'History' }[
      screen
    ] + ' · TrafficPulse';
  if (screen === 'history') renderHistory();
  if (screen === 'domains') renderDomains();
  if (screen === 'studio') render();
  paintTabs();
  collections();
  document.body.classList.remove('menu-open');
  window.scrollTo(0, 0);
}
function studio() {
  if (location.hash !== '#studio') location.hash = 'studio';
  navigate();
}
