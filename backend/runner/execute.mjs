import { get } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { targets, timeoutMs, windowMs, profileSchema } from './profiles.mjs';
import { sample, summarize } from './metrics.mjs';

export function userLimit(profile, elapsed) {
  if (profile.pattern === 'spike') return profile.users;
  return Math.min(
    profile.users,
    1 + Math.floor((profile.users * elapsed) / (profile.duration * 1000))
  );
}

// Read the complete response. A redirect is just another HTTP result.
function measure(port, path, index, stopSignal) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([deadline, stopSignal]);
  return new Promise((resolve) => {
    const request = get(
      { hostname: '127.0.0.1', port, path, signal, headers: { 'X-Attempt': index } },
      (response) => {
        response.once('end', () => resolve(response.statusCode));
        response.once('error', () => resolve('transport'));
        response.resume();
      }
    );
    request.once('error', () => {
      if (stopSignal.aborted) resolve('cancelled');
      else resolve(deadline.aborted ? 'timeout' : 'transport');
    });
  });
}

export async function execute(job, port, checkStatus, save) {
  const profile = profileSchema.parse(job.profile);
  const path = targets.find((target) => target.id === profile.target).path;
  const duration = profile.duration * 1000;
  const attempts = [];
  const controller = new AbortController();
  const start = performance.now();
  const elapsed = () => performance.now() - start;
  let nextStart = 0,
    nextCheck = 0,
    windowStart = 0,
    seq = 0;
  let stopping = false;

  function launch() {
    const sent = elapsed();
    const attempt = {};
    attempts.push(attempt);
    attempt.done = measure(port, path, attempts.length, controller.signal).then((outcome) => {
      attempt.end = elapsed();
      attempt.latencyMs = Math.round(attempt.end - sent);
      attempt.outcome = outcome;
    });
    // Both users share one rate budget. Never catch up missed starts.
    nextStart = sent + 1000 / profile.maxRps;
  }

  try {
    while (true) {
      if (elapsed() >= nextCheck) {
        stopping = (await checkStatus()) === 'stopping';
        if (stopping) controller.abort();
        nextCheck = elapsed() + 150;
      }
      const now = elapsed();
      const users = userLimit(profile, now);
      const busy = attempts.filter((a) => !a.outcome).length;
      if (!stopping && now < duration && now >= nextStart && busy < users) launch();

      const done = (stopping || now >= duration) && attempts.every((a) => a.outcome);
      if (done || now - windowStart >= windowMs) {
        const point = sample(attempts, ++seq, windowStart, now, users);
        const summary = summarize(attempts, now);
        summary.drainMs = Math.max(0, now - duration);
        await save(point, summary, done);
        windowStart = now;
      }
      if (done) break;
      await sleep(10);
    }
  } finally {
    controller.abort();
    await Promise.all(attempts.map((a) => a.done));
  }
}
