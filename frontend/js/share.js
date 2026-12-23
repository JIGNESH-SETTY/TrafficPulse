/* Draw a local, anonymous result card. Only numeric metrics enter the card. */
const ResultCard = (() => {
  const green = '#48f49b',
    pale = '#bef9ce',
    white = '#f4f6fa',
    gray = '#a2abb8';
  const number = (n) => n.toLocaleString('en-US');
  function draw(canvas, run) {
    const ctx = canvas.getContext('2d');
    const { samples, config, peak, elapsed, total, failed, p95, avg } = run;
    const last = samples.at(-1);
    if (!last) return;
    canvas.width = 1600;
    canvas.height = 900;
    ctx.fillStyle = '#0d1014';
    ctx.fillRect(0, 0, 1600, 900);
    const aura = ctx.createRadialGradient(1440, 0, 0, 1440, 0, 680);
    aura.addColorStop(0, '#0b4c30');
    aura.addColorStop(1, '#0d101400');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, 1600, 900);
    function label(text, x, y, size, color = white, weight = 500, align = 'left') {
      ctx.fillStyle = color;
      ctx.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = align;
      ctx.fillText(text, x, y);
    }
    function line(points, color, width) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    [5, 14, 22, 14, 5].forEach((h, i) =>
      line(
        [
          [82 + i * 13 + h * 0.3, 85 - h],
          [82 + i * 13 - h * 0.3, 85 + h],
        ],
        green,
        8
      )
    );
    label('TrafficPulse', 157, 100, 42, white, 680);
    label('SIMULATED LOAD TEST', 1520, 93, 23, green, 650, 'right');
    label(
      config.users +
        ' virtual users    /    ' +
        elapsed +
        ' seconds    /    ' +
        (config.pattern === 'spike' ? 'Instant spike' : 'Linear ramp-up'),
      79,
      184,
      29,
      gray
    );
    const metrics = [
      ['Avg. throughput', number(avg) + ' rps', green],
      ['P95 latency', number(p95) + ' ms', pale],
      ['Total requests', number(total), white],
      ['Error rate', ((100 * failed) / total).toFixed(2) + '%', white],
    ];
    metrics.forEach(([name, value, color], i) => {
      label(name, 80 + i * 390, 282, 27, gray);
      label(value, 80 + i * 390, 355, 57, color, 630);
    });
    const x = (sec) => 100 + (sec / elapsed) * 1400;
    for (let j = 0; j <= 4; j++)
      line(
        [
          [100, 420 + 86 * j],
          [1500, 420 + 86 * j],
        ],
        '#272f35',
        2
      );
    function plot(key, limit, color) {
      const points = [
        [100, 764],
        ...samples.map((s) => [x(s.elapsed), 764 - (331 * s[key]) / limit]),
      ];
      line(points, color, 4);
      const fill = ctx.createLinearGradient(0, 407, 0, 764);
      fill.addColorStop(0, color + '45');
      fill.addColorStop(1, color + '02');
      ctx.lineTo(1500, 764);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    plot('rps', peak * 1.04, green);
    plot('p95', Math.max(...samples.map((s) => s.p95)) * 1.35, pale);
    for (let i = 0; i <= 4; i++)
      label(
        Number(((elapsed * i) / 4).toFixed(2)) + 's',
        100 + i * 350,
        804,
        22,
        gray,
        450,
        'center'
      );
    label('Peak throughput  ' + number(peak) + ' rps', 80, 862, 24, green);
    label(
      'Peak P95  ' + number(Math.max(...samples.map((s) => s.p95))) + ' ms',
      1520,
      862,
      24,
      pale,
      500,
      'right'
    );
  }
  function caption(r) {
    return (
      'TrafficPulse · Simulated load test\n' +
      r.config.users +
      ' virtual users · ' +
      r.elapsed +
      's\n' +
      number(r.total) +
      ' requests · ' +
      number(r.avg) +
      ' avg. RPS · ' +
      r.p95 +
      ' ms P95 · ' +
      ((100 * r.failed) / r.total).toFixed(2) +
      '% errors'
    );
  }
  return { draw, caption };
})();
