-- A browser owns a private workspace. Store a digest, never the cookie itself.
CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Existing guest rows keep their cookie and have no username.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS password_key bytea;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS salt text;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS expires_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS unique_username ON workspaces(username);

CREATE TABLE IF NOT EXISTS runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  submission_id uuid NOT NULL,
  profile jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','stopping','stopped','completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  worker_token uuid,
  lease_until timestamptz,
  summary jsonb,
  failure text,
  UNIQUE (workspace_id, submission_id)
);

-- The local fixture is shared. Admit just one job, even with concurrent submissions.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_run ON runs ((1))
  WHERE status IN ('queued','running','stopping');
CREATE INDEX IF NOT EXISTS workspace_history ON runs (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS samples (
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  seq integer NOT NULL CHECK (seq > 0),
  metrics jsonb NOT NULL,
  PRIMARY KEY (run_id, seq)
);
