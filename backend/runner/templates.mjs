import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { TargetError } from './destination.mjs';

const value = z
  .string()
  .max(2048)
  .regex(/^[ -~]*$/);
const template = z.strictObject({
  workspace: z.uuid(),
  url: z.url(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  headers: z
    .record(z.string().regex(/^(accept|accept-language|if-match|x-[a-z0-9-]+)$/i), value)
    .optional(),
  query: z.record(z.string(), value).optional(),
  json: z.unknown().optional(),
  bearer: value.optional(),
  apiKey: value.optional(),
});

// Only an operator can define a request. PostgreSQL stores the template name, never its secrets.
export async function configure(endpoint, profile, workspace, file = 'requests.local') {
  if (!profile.template) return endpoint;
  try {
    const data = JSON.parse(process.env.PULSE_TEMPLATES || (await readFile(file, 'utf8')));
    const item = template.parse(data[profile.template]);
    if (
      !workspace ||
      item.workspace !== workspace ||
      item.url !== endpoint.url.href ||
      item.method !== profile.method
    )
      throw Error();
    if (item.method === 'GET' && item.json !== undefined) throw Error();
    const headers = { ...item.headers };
    if (item.bearer) headers.Authorization = 'Bearer ' + item.bearer;
    if (item.apiKey) headers['X-API-Key'] = item.apiKey;
    for (const [name, v] of Object.entries(item.query ?? {}))
      endpoint.url.searchParams.append(name, v);
    const body = JSON.stringify(item.json);
    if (body) {
      if (Buffer.byteLength(body) > 65536) throw Error();
      headers['Content-Length'] = Buffer.byteLength(body);
      headers['Content-Type'] = 'application/json';
    }
    return { ...endpoint, method: item.method, headers, body };
  } catch {
    throw new TargetError(
      'Check requests.local for a valid template matching this workspace, method and exact URL.'
    );
  }
}
