/* Entry page. Preview inputs are kept separate from saved studio drafts. */
(() => {
  const density = $('density'),
    nav = document.querySelector('.home-nav');
  const stage = $('preview-stage'),
    toggle = $('home-menu');
  const options = [templates[0], templates[1], templates[6]];
  let step = 0,
    chosen = 0,
    pattern = 'spike';
  const total = () => Number(density.value);

  function updateLoad() {
    const n = total();
    $('load-label').textContent = n;
    $('sample-load').textContent = n + (n === 1 ? ' virtual user' : ' virtual users');
    density.setAttribute('aria-valuetext', $('sample-load').textContent);
    drawPreview();
    if ($('walk-slider')) $('walk-slider').value = n;
    if ($('walk-number')) $('walk-number').textContent = n;
    if (step === 2) trace();
  }
  function menu(open) {
    nav.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.ariaLabel = open ? 'Close navigation' : 'Open navigation';
  }
  toggle.onclick = () => menu(!nav.classList.contains('nav-open'));
  document.addEventListener('click', (e) => {
    if (!toggle.contains(e.target)) menu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') menu(false);
  });
  for (const link of all(
    '.home-nav nav a,.explore,.home-footer .home-brand,.home-nav .home-brand'
  )) {
    link.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || screen !== 'home') return;
      e.preventDefault();
      const id = link.hash.slice(1);
      window.history.replaceState(null, '', link.hash);
      $(id).scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
      for (const a of all('.home-nav nav a')) {
        if (a.hash === link.hash) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    });
  }
  function previewConfig(i = chosen) {
    return { ...options[i].config, users: total(), duration: 10, pattern };
  }
  function trace() {
    const run = Simulation.create(previewConfig(), 37);
    while (run.status === 'Running') Simulation.sample(run);
    const coords = run.samples.map((s, i) => [(i + 1) * 23, 146 - (127 * s.rps) / run.peak]);
    const line = 'M0 146' + coords.map(([x, y]) => ' L' + x + ' ' + y.toFixed(2)).join('');
    stage.innerHTML = `<div><label>Average throughput</label><div class="preview-reading">${fmt(run.avg)} <small>req/s</small></div>
      <svg class="trace-demo" viewBox="0 0 460 160" preserveAspectRatio="none" role="img" aria-label="Simulated throughput over 10 seconds">
      <defs><linearGradient id="walk-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#48f49b" stop-opacity=".3"/><stop offset="1" stop-color="#48f49b" stop-opacity="0"/></linearGradient></defs>
      <path d="M0 20H460M0 83H460M0 146H460" fill="none" stroke="#ffffff24" stroke-dasharray="3 4"/>
      <path d="${line} V146Z" fill="url(#walk-fade)"/>
      <path class="trace" d="${line}" pathLength="1" stroke="#48f49b" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/></svg></div>`;
  }
  function walkthrough(next) {
    step = next;
    all('[data-step]').forEach((el) =>
      el.setAttribute('aria-pressed', Number(el.dataset.step) === step)
    );
    $('walk-next').textContent = ['Set load', 'See results', 'Run 10s demo'][step];
    if (step === 0) {
      stage.innerHTML =
        '<div><label>Choose a sample endpoint</label><div style="height:16px"></div>' +
        options
          .map(
            ({ config: c }, i) =>
              '<button class="probe" data-probe="' +
              i +
              '" aria-pressed="' +
              (i === chosen) +
              '"><span class="probe-method">' +
              c.method +
              '</span>' +
              new URL(c.url).pathname +
              '</button>'
          )
          .join('') +
        '</div>';
    } else if (step === 1) {
      stage.innerHTML = `<div><label for="walk-slider">Concurrent load</label>
        <div class="preview-reading"><span id="walk-number">${total()}</span> <small>virtual users</small></div>
        <input id="walk-slider" type="range" min="1" max="500" value="${total()}">
        <div class="walk-patterns"><button data-shape="spike" aria-pressed="${pattern === 'spike'}">Instant spike</button>
        <button data-shape="ramp" aria-pressed="${pattern === 'ramp'}">Linear ramp</button></div></div>`;
      $('walk-slider').oninput = (e) => {
        density.value = e.target.value;
        updateLoad();
      };
    } else trace();
  }
  $('walk-steps').onclick = (e) => {
    const button = e.target.closest('[data-step]');
    if (button) walkthrough(Number(button.dataset.step));
  };
  stage.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-probe')) {
      chosen = Number(b.dataset.probe);
      drawPreview();
      all('.probe').forEach((el) => el.setAttribute('aria-pressed', el === b));
    }
    if (b.dataset.shape) {
      pattern = b.dataset.shape;
      drawPreview();
      all('[data-shape]').forEach((el) => el.setAttribute('aria-pressed', el === b));
    }
  };
  function demo() {
    if (running()) {
      studio();
      return;
    }
    const item = options[chosen],
      config = previewConfig();
    openRequest({ ...item, config, id: uuid(), name: item.name + ' demo' });
    if (draft.users !== config.users)
      notify('Demo limited to 20 users. Verify the sample domain to raise the limit.');
    start();
  }
  $('hero-demo').onclick = demo;
  $('walk-next').onclick = () => (step < 2 ? walkthrough(step + 1) : demo());
  density.oninput = updateLoad;

  function drawPreview() {
    const run = Simulation.create(previewConfig(), 37);
    while (run.status === 'Running') Simulation.sample(run);
    $('home-rps').innerHTML = fmt(run.avg) + ' <small>req/s</small>';
    $('home-latency').innerHTML = run.p95 + ' <small>ms</small>';
    $('home-errors').innerHTML = rate(run).toFixed(2) + '<small>%</small>';
    const points = run.samples.map((point, index) => [
      25 * (index + 1),
      150 - (130 * point.rps) / run.peak,
    ]);
    const line = 'M0 150 ' + points.map(([x, y]) => 'L' + x + ' ' + y).join(' ');
    $('home-chart').innerHTML =
      `<svg viewBox="0 0 500 154" role="img" aria-label="Simulated throughput over 10 seconds">
      <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#46ecac" stop-opacity=".36"/><stop offset="1" stop-color="#46ecac" stop-opacity=".01"/></linearGradient></defs>
      <path d="M0 0H500 M0 50H500 M0 100H500 M0 150H500" stroke="#ffffff20" stroke-dasharray="4 5"/>
      <path d="${line} V150 Z" fill="url(#fill)"/>
      <path d="${line}" stroke="#50e9ac" stroke-width="2.6" stroke-linejoin="round" fill="none"/>
      <circle cx="500" cy="${points.at(-1)[1]}" r="5" fill="#50e9ac" stroke="#113c2a" stroke-width="2"/>
    </svg>`;
  }
  updateLoad();
  walkthrough(0);
})();
