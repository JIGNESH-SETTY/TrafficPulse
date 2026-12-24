// Simulation mode only. Live requests use live/index.js.
function updateTarget(report = false, clamp = false) {
  draft.url = $('url').value.trim();
  const { host, error } = Simulation.inspect(draft.url);
  const trusted = host && domains.includes(host);
  $('trust').title = trusted
    ? 'Verified in simulation mode'
    : 'Verify domain for higher concurrency';
  const max = trusted ? 500 : 20;
  $('trust').className = trusted ? '' : 'unverified';
  $('trust').innerHTML = trusted
    ? icon('shield') + 'Verified'
    : host
      ? icon('shield') + 'Verify domain'
      : '';
  $('trust').hidden = !host;
  $('slider').max = $('users').max = $('maximum').textContent = max;
  if (clamp && host && Number($('users').value) > max) $('users').value = max;
  $('url-error').hidden = !(report && error);
  $('url-error').textContent = error
    ? error + ' For your own GET endpoint, choose Test URL live.'
    : '';
  $('url').setAttribute('aria-invalid', !!(report && error));
  document.querySelector('.address').setAttribute('aria-invalid', !!(report && error));
  return updateUsers() && !!host;
}
function updateUsers() {
  const max = Number($('users').max);
  const count = Number($('users').value);
  const valid = Number.isInteger(count) && count >= 1 && count <= max;
  draft.users = count;
  $('slider').value = count;
  $('slider').style.setProperty(
    '--fill',
    (100 * (Number($('slider').value) - 1)) / (max - 1) + '%'
  );
  $('user-error').hidden = valid;
  $('users').setAttribute('aria-invalid', !valid);
  $('user-error').textContent =
    max === 20
      ? 'Use 1–20 users or verify this domain for up to 500.'
      : 'Enter a whole number from 1 to 500.';
  return valid;
}
function refreshChoices() {
  all('[data-duration]').forEach((el) =>
    el.setAttribute('aria-pressed', Number(el.dataset.duration) === draft.duration)
  );
  all('[data-pattern]').forEach((el) =>
    el.setAttribute('aria-pressed', el.dataset.pattern === draft.pattern)
  );
  updateCounts();

  $('method').style.width =
    { GET: 86, PUT: 86, POST: 92, PATCH: 101, DELETE: 108 }[draft.method] + 'px';
  $('method').parentElement.style.color = {
    GET: 'var(--good)',
    POST: 'var(--warn)',
    DELETE: 'var(--bad)',
    PUT: 'var(--sky)',
    PATCH: 'var(--purple)',
  }[draft.method];
}
function loadConfig(config) {
  draft = structuredClone(config);
  base = structuredClone(config);
  $('url').value = draft.url;
  $('method').value = draft.method;
  $('users').value = draft.users;
  updateTarget(false, true);
  refreshChoices();
  if (draft.redacted) notify('Re-enter private fields removed from this saved configuration.');
}
function blankOutput() {
  current = Simulation.create(draft, 0);
  current.status = 'Ready';
  tab = 'summary';
  Charts.hide();
  render();
}
$('url').oninput = () => {
  updateTarget();
  updateCounts();
  if (pane === 'params') paintEditor();
};
$('url').onblur = () => updateTarget(true, true);
$('method').onchange = () => {
  draft.method = $('method').value;
  refreshChoices();
  paintTabs();
  if (pane === 'body') paintEditor();
};
$('users').oninput = updateUsers;
$('slider').oninput = () => {
  $('users').value = $('slider').value;
  updateUsers();
};
$('config').onsubmit = (e) => {
  e.preventDefault();
  if (running()) finish(true);
  else start();
};
function start() {
  if (running() || !validate()) return;
  current = Simulation.create(draft, Math.floor(Math.random() * 100000));
  tab = 'summary';
  Charts.hide();
  current.name = entry().name;
  $('controls').disabled = $('url').disabled = $('method').disabled = $('trust').disabled = true;
  $('mode-title').textContent = 'Simulation running';
  document.body.classList.add('is-running');
  $('run').classList.add('danger');
  $('run').innerHTML = icon('stop') + 'Stop test';
  $('announce').textContent = 'Simulated load test started';
  interval = setInterval(() => {
    const until = Math.floor((Date.now() - current.start) / 500);
    while (current.samples.length < until && current.status === 'Running')
      Simulation.sample(current);
    if (current.status === 'Completed') finish(false);
    else render();
  }, 500);
  render();
  if (innerWidth <= 760) $('run').scrollIntoView({ block: 'start' });
}
function finish(stop) {
  clearInterval(interval);
  interval = null;
  if (stop) current.status = 'Stopped';
  $('controls').disabled = $('url').disabled = $('method').disabled = $('trust').disabled = false;
  $('mode-title').textContent = 'Simulation mode';
  document.body.classList.remove('is-running');
  $('run').classList.remove('danger');
  $('run').innerHTML = icon('play') + 'Simulate<kbd>Ctrl ↵</kbd>';
  runs.unshift(current);
  runs = runs.slice(0, 50);
  selected = selected.filter((id) => runs.some((run) => run.id === id));
  persist();
  render();
  if (screen === 'history') renderHistory();
  notify(
    (stop ? 'Stopped' : 'Completed') +
      ' · ' +
      fmt(current.total) +
      ' requests simulated. Saved to History.'
  );
}
