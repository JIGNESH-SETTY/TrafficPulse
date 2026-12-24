import { readFile } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { targets } from './profiles.mjs';

const approvalFile = new URL('../../approved-urls.local', import.meta.url);
export class TargetError extends Error {}

async function approved(url) {
  let text;
  try {
    text = process.env.PULSE_APPROVED_URLS || (await readFile(approvalFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw new TargetError('Cannot read approved-urls.local.');
  }
  return text.split(/\r?\n/).some((line) => {
    const entry = line.trim();
    return (
      entry && !entry.startsWith('#') && URL.canParse(entry) && new URL(entry).href === url.href
    );
  });
}

async function publicAddress(host) {
  const resolver = new Resolver({ timeout: 1200, tries: 1 });
  try {
    return await resolver.resolve4(host);
  } catch {
    throw new TargetError('Could not resolve the approved HTTPS hostname to an IPv4 address.');
  }
}

// Check the policy at admission and again immediately before execution.
// A live profile never supplies headers, a request body or a redirect destination.
export async function destination(profile, fixturePort, appPort = 3000, policy = {}) {
  if (profile.target !== 'custom') {
    const fixture = targets.find((target) => target.id === profile.target);
    return { url: new URL('http://127.0.0.1:' + fixturePort + fixture.path), fixture: true };
  }
  const raw = profile.url;
  if (!/^https?:\/\/[^/]/i.test(raw) || /[?#\\\s]/.test(raw) || !URL.canParse(raw)) {
    throw new TargetError('Enter a full HTTP or HTTPS URL without a query, fragment or spaces.');
  }
  const url = new URL(raw);
  if (url.username || url.password || raw.split('/')[2].includes('@')) {
    throw new TargetError('Remove credentials from the URL.');
  }

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (local) {
    if (process.env.CONTAINER_MODE)
      throw new TargetError(
        'Localhost refers to the container. Use native npm start for local targets.'
      );
    const port = Number(url.port);
    if (port < 1024 || [Number(appPort), Number(fixturePort), 15439, 15440].includes(port)) {
      throw new TargetError(
        'Choose your own development API port (1024–65535), separate from TrafficPulse.'
      );
    }
    return { url, address: url.hostname === '[::1]' ? '::1' : '127.0.0.1' };
  }

  if (url.protocol !== 'https:' || url.port || isIP(url.hostname) || !url.hostname.includes('.')) {
    throw new TargetError(
      'Use localhost with a development port, or an approved public HTTPS hostname on port 443.'
    );
  }
  if (!(await (policy.approved ?? approved)(url))) {
    throw new TargetError(
      'Add this exact HTTPS URL to approved-urls.local in the TrafficPulse project folder, then retry.'
    );
  }
  {
    const challenge = policy.challenge ?? process.env.PULSE_DNS_TOKEN;
    if (!/^[a-f0-9]{32,64}$/.test(challenge ?? ''))
      throw new TargetError(
        'Set PULSE_DNS_TOKEN before starting the server. See the hosted API guide.'
      );
    const resolver = new Resolver({ timeout: 1200, tries: 1 });
    const records = await (policy.resolveTxt ?? resolver.resolveTxt.bind(resolver))(
      '_trafficpulse.' + url.hostname
    ).catch(() => []);
    if (!records.some((parts) => parts.join('') === 'trafficpulse=' + challenge))
      throw new TargetError('DNS ownership check failed. Check the _trafficpulse TXT record.');
  }
  const addresses = await (policy.resolve ?? publicAddress)(url.hostname);
  if (
    !addresses.length ||
    addresses.some((address) => isIP(address) !== 4 || ipaddr.parse(address).range() !== 'unicast')
  ) {
    throw new TargetError('The approved hostname must resolve only to public IPv4 addresses.');
  }
  return { url, address: addresses[0] };
}
