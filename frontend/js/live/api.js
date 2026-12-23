// All requests are same-origin. The browser handles the workspace cookie.
async function request(path, options) {
  if (location.protocol === 'file:')
    throw new Error('Start TrafficPulse with npm start and open http://127.0.0.1:3030.');
  const response = await fetch('/api/v1' + path, { ...options, signal: AbortSignal.timeout(4500) });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Live service unavailable. Open the address printed by npm start.');
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const listTargets = () => request('/targets');
export const listRuns = (before) =>
  request('/runs' + (before ? '?before=' + encodeURIComponent(before) : ''));
export const readRun = (id) => request('/runs/' + id);
export const startRun = (profile, key) =>
  request('/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(profile),
  });
export const stopRun = (id) =>
  request('/runs/' + id + '/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
