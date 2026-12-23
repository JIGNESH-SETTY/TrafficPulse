import express from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { history, report, stop, submit } from './database/runs.mjs';
import { targets, profileSchema } from './runner/profiles.mjs';

const digest = (value) => createHash('sha256').update(value).digest('hex');
const id = z.uuid();

// This is a local single-owner workspace, not an internet-facing login system.
async function workspace(pool, req, res) {
  const token = req.headers.cookie?.match(/(?:^|; *)pulse=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (token) {
    const { rows } = await pool.query('SELECT id FROM workspaces WHERE token_hash=$1', [
      digest(token),
    ]);
    if (rows.length) return rows[0].id;
  }
  if (req.path !== '/targets') return null;
  const secret = randomBytes(32).toString('hex');
  const { rows } = await pool.query('INSERT INTO workspaces(token_hash) VALUES($1) RETURNING id', [
    digest(secret),
  ]);
  res.cookie('pulse', secret, {
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 365 * 86400000,
    path: '/api/v1',
  });
  return rows[0].id;
}

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const allowed = ['localhost', '127.0.0.1'].map((host) => host + ':' + req.socket.localPort);
    if (!allowed.includes(req.headers.host)) return res.sendStatus(403);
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
      (origin && origin !== 'http://' + req.headers.host) ||
      req.get('sec-fetch-site') === 'cross-site'
    )
      return res.status(403).json({ error: 'Open TrafficPulse locally.' });
    if (req.method === 'POST' && !req.is('application/json'))
      return res.status(415).json({ error: 'Expected JSON.' });
    req.workspace = await workspace(pool, req, res);
    if (!req.workspace)
      return res.status(401).json({ error: 'Refresh to reconnect your workspace.' });
    next();
  });

  api.get('/targets', (req, res) => res.json(targets));
  api.get('/runs', async (req, res) => {
    const cursor = req.query.before;
    if (cursor !== undefined && !id.safeParse(cursor).success)
      return res.status(400).json({ error: 'Invalid cursor.' });
    res.json(await history(pool, req.workspace, cursor));
  });
  api.post('/runs', async (req, res) => {
    const key = id.safeParse(req.get('Idempotency-Key'));
    const profile = profileSchema.safeParse(req.body);
    if (!key.success) return res.status(400).json({ error: 'A submission UUID is required.' });
    if (!profile.success)
      return res.status(422).json({
        error: 'Choose a listed endpoint, 1–2 users, 5 or 10 seconds and up to 5 starts/s.',
      });
    const { code, body } = await submit(pool, req.workspace, key.data, profile.data);
    res.status(code).json(body);
  });

  function runRoute(action) {
    return async (req, res) => {
      const uuid = id.safeParse(req.params.id);
      const run = uuid.success && (await action(pool, req.workspace, uuid.data));
      if (!run) return res.status(404).json({ error: 'Run not found.' });
      res.json(run);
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
