import { configure } from './runner/templates.mjs';
import express from 'express';
import { identify, accountRoutes } from './accounts.mjs';
import { destination, TargetError } from './runner/destination.mjs';
import { evaluation } from './runner/checks.mjs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { history, report, stop, submit } from './database/runs.mjs';
import { targets, profileSchema } from './runner/profiles.mjs';

const id = z.uuid();
const withChecks = (run) => ({ ...run, evaluation: evaluation(run) });

export function createApp(pool, workerReady = () => true) {
  const app = express();
  const hosted = Boolean(process.env.PULSE_HOSTED);
  const publicOrigin = process.env.RENDER_EXTERNAL_URL;
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const allowed = ['localhost', '127.0.0.1'].map((host) => host + ':' + req.socket.localPort);
    if (
      hosted
        ? !publicOrigin || 'https://' + req.headers.host !== publicOrigin
        : !allowed.includes(req.headers.host)
    )
      return res.sendStatus(403);
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'"
    );
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  const api = express.Router();
  api.use(express.json({ limit: '4kb' }));
  api.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (
      (origin && origin !== (hosted ? publicOrigin : 'http://' + req.headers.host)) ||
      req.get('sec-fetch-site') === 'cross-site'
    )
      return res.status(403).json({ error: 'Open TrafficPulse locally.' });
    if (req.method === 'POST' && !req.is('application/json'))
      return res.status(415).json({ error: 'Expected JSON.' });
    next();
  });
  api.get('/health', async (req, res) => {
    await pool.query('SELECT 1');
    const ready = workerReady();
    res.status(ready ? 200 : 503).json({
      database: 'ready',
      worker: ready ? 'ready' : 'offline',
      error: ready ? undefined : 'Waiting for the worker. Refresh in a moment.',
    });
  });

  api.use(async (req, res, next) => {
    req.identity = await identify(pool, req, res);
    req.workspace = req.identity?.id;
    if (!req.workspace)
      return res.status(401).json({ error: 'Refresh to reconnect your workspace.' });
    next();
  });

  accountRoutes(api, pool);

  api.use('/runs', (req, res, next) => {
    const expected = req.get('X-Workspace');
    if (expected && expected !== (req.identity.username ?? 'guest:local'))
      return res.status(401).json({ error: 'Workspace changed.' });
    next();
  });
  api.get('/targets', (req, res) => res.json(targets));
  api.get('/runs', async (req, res) => {
    const cursor = req.query.before;
    if (cursor !== undefined && !id.safeParse(cursor).success)
      return res.status(400).json({ error: 'Invalid cursor.' });
    res.json((await history(pool, req.workspace, cursor)).map(withChecks));
  });
  api.post('/runs', async (req, res) => {
    if (!workerReady())
      return res.status(503).json({ error: 'Worker unavailable. Refresh before retrying.' });
    const key = id.safeParse(req.get('Idempotency-Key'));
    const profile = profileSchema.safeParse(req.body);
    if (!key.success) return res.status(400).json({ error: 'A submission UUID is required.' });
    if (!profile.success)
      return res.status(422).json({
        error:
          'Confirm permission and choose a valid endpoint, 1–2 users, 5 or 10 seconds and up to 5 starts/s.',
      });
    if (profile.data.target === 'custom') {
      if (hosted && (!req.identity.username || req.workspace !== process.env.PULSE_OWNER_ID))
        return res.status(403).json({
          error:
            'Custom API testing is limited to the configured owner account on this deployment.',
        });
      try {
        const endpoint = await destination(profile.data, null, req.socket.localPort);
        profile.data.url = endpoint.url.href;
        await configure(endpoint, profile.data, req.workspace);
      } catch (error) {
        if (error instanceof TargetError) return res.status(422).json({ error: error.message });
        throw error;
      }
    }
    const { code, body } = await submit(pool, req.workspace, key.data, profile.data);
    res.status(code).json(body);
  });

  function runRoute(action) {
    return async (req, res) => {
      const uuid = id.safeParse(req.params.id);
      const run = uuid.success && (await action(pool, req.workspace, uuid.data));
      if (!run) return res.status(404).json({ error: 'Run not found.' });
      res.json(withChecks(run));
    };
  }
  api.get('/runs/:id', runRoute(report));
  api.post('/runs/:id/stop', runRoute(stop));
  api.use((req, res) => res.status(404).json({ error: 'Unknown route.' }));
  app.use('/api/v1', api);
  app.use(
    express.static(fileURLToPath(new URL('../frontend/', import.meta.url)), { index: 'index.html' })
  );
  app.use((error, req, res, next) => {
    if (error.status === 400 || error.status === 413)
      return res.status(error.status).json({ error: 'Invalid JSON or request too large.' });
    console.error('API:', error.message);
    res.status(503).json({ error: 'Database unavailable. Retry shortly.' });
  });
  return app;
}
