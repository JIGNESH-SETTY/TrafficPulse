import http from 'node:http';
import https from 'node:https';
import { timeoutMs } from './profiles.mjs';

// Pin the validated destination while keeping the original host for TLS and HTTP.
// Node's HTTP clients return 3xx as measured responses without following Location.
export function measure(
  { url, fixture, address, method = 'GET', headers, body },
  index,
  stopSignal
) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([deadline, stopSignal]);
  const client = url.protocol === 'https:' ? https : http;
  const options = { signal, method, headers };
  if (fixture) options.headers = { 'X-Attempt': index };
  else {
    options.agent = false;
    options.autoSelectFamily = false;
    options.lookup = (_hostname, _options, callback) =>
      callback(null, address, address === '::1' ? 6 : 4);
  }
  return new Promise((resolve) => {
    function failure(error) {
      if (stopSignal.aborted) resolve('cancelled');
      else if (deadline.aborted) resolve('timeout');
      else
        resolve(
          {
            ECONNREFUSED: 'connection refused',
            ECONNRESET: 'connection reset',
            CERT_HAS_EXPIRED: 'expired certificate',
            DEPTH_ZERO_SELF_SIGNED_CERT: 'untrusted certificate',
          }[error.code] ?? 'transport'
        );
    }
    const request = client.request(url, options, (response) => {
      let bytes = 0;
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) {
          resolve('oversized');
          response.destroy();
        }
      });
      response.once('end', () => resolve(response.statusCode));
      response.once('error', failure);
    });
    request.once('error', failure);
    request.end(body);
  });
}
