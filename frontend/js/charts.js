/* SVG charts share the same samples as the summary and exported report. */
const Charts = (() => {
  const plot = document.getElementById('plot'),
    chart = document.getElementById('chart');
  const tip = document.getElementById('tooltip');
  const show = { throughput: true, latency: true };
  const format = (n) => n.toLocaleString('en-US');
  let frame, selected, lastRun;
  const fix = (n) => Number(n.toFixed(2));

  function path(points) {
    if (!points.length) return '';
    let d = 'M' + points[0].join(' ');
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        prev = points[i - 2] || a,
        next = points[i + 1] || b;
      d +=
        ' C' +
        [
          fix(a[0] + (b[0] - prev[0]) * 0.135),
          fix(a[1] + (b[1] - prev[1]) * 0.135),
          fix(b[0] - (next[0] - a[0]) * 0.135),
          fix(b[1] - (next[1] - a[1]) * 0.135),
          ...b,
        ].join(' ');
    }
    return d;
  }
  function series(id, points, color, bottom, opacity, width) {
    if (points.length < 2) return '';
    const line = path(points);
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/>
      <stop offset="1" stop-color="${color}" stop-opacity=".015"/></linearGradient></defs>
      <path d="${line} L${points.at(-1)[0]},${bottom} L${points[0][0]},${bottom}Z" fill="url(#${id})"/>
      <path d="${line}" stroke="${color}" vector-effect="non-scaling-stroke" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  function spark(samples, index, color) {
    const recent = samples.slice(-30);
    if (recent.length < 2) return '';
    const values = recent.map((s, i) => {
      const prev = recent[i - 1] || s,
        prev2 = recent[i - 2] || prev;
      const smooth = (key) => s[key] * 0.54 + prev[key] * 0.31 + prev2[key] * 0.15;
      return [smooth('rps'), smooth('p95'), smooth('count'), smooth('rate')][index];
    });
    if (index === 2) {
      const bars = values.slice(-20),
        max = Math.max(...bars),
        base = 0.8 * Math.min(...bars);
      return `<svg class="spark" viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true">${bars
        .map((n, i) => {
          const h = 6 + (28 * (n - base)) / (max - base);
          return `<rect x="${i * 5}" y="${37 - h}" rx="1.4" width="3.2" height="${h}" fill="${color}" opacity="${0.4 + (0.58 * h) / 34}"/>`;
        })
        .join('')}</svg>`;
    }
    const min = Math.min(...values),
      span = Math.max(...values) - min;
    const points = values.map((v, i) => [
      fix((i * 220) / (values.length - 1)),
      fix(span ? 36 - (26 * (v - min)) / span : 25),
    ]);
    return `<svg class="spark" aria-hidden="true" viewBox="0 0 220 50" preserveAspectRatio="none">${series('spark' + index, points, color, 51, 0.26, 1.7)}</svg>`;
  }
  function ceiling(n) {
    const order = 10 ** Math.floor(Math.log10(Math.max(1, n / 4)));
    return 4 * order * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * order >= n / 4);
  }
  function render(run) {
    lastRun = run;
    const w = plot.clientWidth,
      h = plot.clientHeight;
    if (!w || !h) return;
    const key = document.getElementById('percentile').value.toLowerCase();
    const samples = run.samples,
      duration = run.config.duration;
    const top = 12,
      bottom = h - 28;
    const rmax = ceiling(Math.max(1, run.peak * 1.045));
    const lmax = ceiling(Math.max(1, ...samples.map((s) => s[key] * 1.29)));
    const left = show.throughput ? (rmax >= 1000 ? 46 : 34) : 9;
    const right = w - (show.latency ? (lmax >= 1000 ? 46 : 36) : 11);
    const x = (t) => fix(left + ((right - left) * t) / duration);
    const y = (v, total) => fix(bottom - ((bottom - top) * v) / total);
    const tps = [[left, bottom], ...samples.map((s) => [x(s.elapsed), y(s.rps, rmax)])];
    const lat = [[left, bottom], ...samples.map((s) => [x(s.elapsed), y(s[key], lmax)])];
    let html = '';
    const label = (xx, yy, anchor, value) =>
      `<text text-anchor="${anchor}" x="${xx}" y="${yy}">${value}</text>`;
    for (let i = 0; i <= 4; i++) {
      const yy = y(i, 4);
      html += `<path stroke="var(--grid)" stroke-width="1" ${i ? 'stroke-dasharray="4 4"' : ''} d="M${left} ${yy}H${right}"/>`;
      if (show.throughput) html += label(left - 11, yy + 4, 'end', format((i * rmax) / 4));
      if (show.latency) html += label(right + 10, yy + 4, 'start', format((i * lmax) / 4));
    }
    const ticks = duration === 10 ? 5 : w < 460 ? 3 : w > 880 ? (duration === 30 ? 10 : 12) : 6;
    for (let i = 0; i <= ticks; i++) {
      const t = (i * duration) / ticks;
      html += label(x(t), bottom + 23, 'middle', t + 's');
    }
    if (show.throughput) html += series('blueArea', tps, 'var(--accent)', bottom, 0.27, 2.35);
    if (show.latency) html += series('purpleArea', lat, 'var(--purple)', bottom, 0.15, 2.2);
    if (samples.length) {
      if (show.throughput) html += dot(tps.at(-1), 'var(--accent)');
      if (show.latency) html += dot(lat.at(-1), 'var(--purple)');
    }
    chart.innerHTML = html + '<g id="cursor"></g>';
    frame = { left, right, top, bottom, tps, lat, key, duration, samples };
    if (selected != null && samples.length) inspect(Math.min(selected, samples.length - 1));
    else hide();
  }
  const dot = (p, color) =>
    `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"/>`;
  function inspect(index) {
    const { samples, tps, lat, key, top, bottom, right } = frame;
    if (!samples.length) return;
    const i = (selected = Math.min(samples.length - 1, Math.max(0, index))),
      sample = samples[i];
    const xx = tps[i + 1][0];
    document.getElementById('cursor').innerHTML =
      `<path d="M${xx} ${top}V${bottom}" stroke="var(--muted)" stroke-dasharray="3 3"/>` +
      (show.throughput ? dot(tps[i + 1], 'var(--accent)') : '') +
      (show.latency ? dot(lat[i + 1], 'var(--purple)') : '');
    tip.innerHTML =
      `<strong>${sample.elapsed.toFixed(1)}s</strong> · ${sample.users} VUs` +
      (show.throughput ? `<div>RPS <strong>${format(sample.rps)}</strong></div>` : '') +
      (show.latency
        ? `<div>${key.toUpperCase()} <strong>${format(sample[key])} ms</strong></div>`
        : '') +
      `<div>Errors <strong>${sample.failed}</strong></div>`;
    tip.hidden = false;
    tip.style.left =
      Math.max(0, xx + tip.offsetWidth + 10 > right ? xx - tip.offsetWidth - 10 : xx + 10) + 'px';
    tip.style.top = top + 'px';
  }
  function hide() {
    selected = null;
    tip.hidden = true;
    const cursor = document.getElementById('cursor');
    if (cursor) cursor.replaceChildren();
  }
  plot.addEventListener('pointermove', (e) => {
    if (!frame) return;
    const fraction =
      (e.clientX - plot.getBoundingClientRect().left - frame.left) / (frame.right - frame.left);
    if (fraction < 0 || fraction > 1) return hide();
    inspect(Math.round(fraction * frame.duration * 2) - 1);
  });
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
    if (frame && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      inspect((selected ?? -1) + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  function toggle(metric) {
    show[metric] = !show[metric];
    if (!show.latency && !show.throughput)
      show[metric === 'latency' ? 'throughput' : 'latency'] = true;
    for (const k in show)
      document.querySelector('[data-action="' + k + '"]').setAttribute('aria-pressed', show[k]);
    render(lastRun);
  }
  document.getElementById('percentile').onchange = () => render(lastRun);
  new ResizeObserver(() => {
    if (lastRun) render(lastRun);
  }).observe(plot);
  return { render, spark, toggle, hide };
})();
