import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

export function connect(url) {
  return new pg.Pool({
    connectionString: url,
    max: 4,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
  });
}

export async function migrate(pool) {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(sql);
}

// Exclude credentials and worker leases from every public response.
const fields = 'id, profile, status, created_at, started_at, finished_at, summary, failure';

export async function submit(pool, workspace, key, profile) {
  try {
    const result = await pool.query(
      `INSERT INTO runs (workspace_id, submission_id, profile)
       VALUES ($1, $2, $3) RETURNING ${fields}`,
      [workspace, key, profile]
    );
    return { code: 202, body: result.rows[0] };
  } catch (error) {
    if (error.code !== '23505') throw error;
    // A collision might be a safe retry or an unrelated active job.
    const { rows } = await pool.query(
      `SELECT ${fields} FROM runs WHERE workspace_id=$1 AND submission_id=$2`,
      [workspace, key]
    );
    const existing = rows[0];
    if (!existing)
      return { code: 409, body: { error: 'Another test is active. Try again shortly.' } };
    if (!isDeepStrictEqual(profile, existing.profile)) {
      return {
        code: 409,
        body: { error: 'This submission key already belongs to another profile.' },
      };
    }
    return { code: 200, body: existing };
  }
}

export async function history(pool, workspace, before) {
  const result = await pool.query(
    `SELECT ${fields} FROM runs WHERE workspace_id=$1
     AND ($2::uuid IS NULL OR (created_at,id) < (SELECT created_at,id FROM runs WHERE workspace_id=$1 AND id=$2))
     ORDER BY created_at DESC,id DESC LIMIT 20`,
    [workspace, before]
  );
  return result.rows;
}

export async function report(pool, workspace, id) {
  // One statement gives a consistent snapshot of the summary and all its windows.
  const { rows } = await pool.query(
    `SELECT ${fields}, 'live' AS mode,
      COALESCE((SELECT json_agg(metrics ORDER BY seq) FROM samples WHERE run_id=runs.id),'[]') AS samples
     FROM runs WHERE workspace_id=$1 AND id=$2`,
    [workspace, id]
  );
  return rows[0];
}

export async function stop(pool, workspace, id) {
  await pool.query(
    `UPDATE runs SET
       status=CASE WHEN status='queued' THEN 'stopped' ELSE 'stopping' END,
       finished_at=CASE WHEN status='queued' THEN now() END
     WHERE workspace_id=$1 AND id=$2 AND status IN ('queued','running')`,
    [workspace, id]
  );
  return report(pool, workspace, id);
}

export async function recover(pool) {
  // Partial traffic is never replayed after a worker crash.
  await pool.query(
    `UPDATE runs SET status='failed', finished_at=now(), failure='Worker disconnected. Results are partial.'
     WHERE status IN ('running','stopping') AND lease_until < now()`
  );
}

export async function claim(pool) {
  const { rows } = await pool.query(
    `UPDATE runs SET status='running', started_at=now(), worker_token=$1,
       lease_until=now()+interval '5 seconds'
     WHERE id=(SELECT id FROM runs WHERE status='queued'
       ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING id,profile,worker_token,workspace_id`,
    [randomUUID()]
  );
  return rows[0];
}

export async function heartbeat(pool, job) {
  const { rows } = await pool.query(
    `UPDATE runs SET lease_until=now()+interval '5 seconds'
     WHERE id=$1 AND worker_token=$2 AND lease_until>now()
     AND status IN ('running','stopping') RETURNING status`,
    [job.id, job.worker_token]
  );
  if (!rows.length) throw new Error('Lost worker lease');
  return rows[0].status;
}

export async function publish(pool, job, point, summary, done) {
  // Commit each window with its matching summary. A pending stop wins the final race.
  const { rowCount } = await pool.query(
    `WITH owned AS (
       UPDATE runs SET summary=$3,
       status=CASE WHEN NOT $4 THEN status WHEN status='stopping' THEN 'stopped' ELSE 'completed' END,
       finished_at=CASE WHEN $4 THEN now() END
       WHERE id=$1 AND worker_token=$2 AND lease_until>now() AND status IN ('running','stopping')
       RETURNING id
     )
     INSERT INTO samples(run_id,seq,metrics) SELECT id,$5,$6 FROM owned`,
    [job.id, job.worker_token, summary, done, point.seq, point]
  );
  if (!rowCount) throw new Error('Cannot publish after losing ownership');
}

export async function fail(pool, job) {
  await pool.query(
    `UPDATE runs SET status='failed', finished_at=now(), failure='Execution interrupted. Results are partial.'
     WHERE id=$1 AND worker_token=$2 AND status IN ('running','stopping')`,
    [job.id, job.worker_token]
  );
}
