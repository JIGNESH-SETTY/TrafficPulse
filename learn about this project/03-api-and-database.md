# 3 · REST API and PostgreSQL

Read [api.mjs](../backend/api.mjs), [schema.sql](../backend/database/schema.sql) and [runs.mjs](../backend/database/runs.mjs) together. The route decides whether the request makes sense. The database determines which changes can commit together.

## REST contract

The prefix is /api/v1. Use the dashboard on the same local origin. The dashboard fetches targets first to establish a browser workspace.

| Request | Meaning | Expected result |
|---|---|---|
| GET /targets | Open workspace and list built-in test routes | 200 with target IDs and descriptions |
| POST /runs | Submit the profile with an Idempotency-Key UUID | 202 for new work, 200 for an identical retry |
| GET /runs | Read newest reports for this workspace | Array of at most 20 summaries |
| GET /runs?before=UUID | Fetch the previous page | Rows older than that run |
| GET /runs/:id | Read one run and its ordered windows | One live report or 404 |
| POST /runs/:id/stop | Request cancellation with an empty JSON object | Updated report, possibly still stopping |

A sample request body for POST /runs follows. Only the five listed fields are accepted. All POSTs need application/json.

```json
{
  "target": "orders",
  "users": 2,
  "pattern": "ramp",
  "duration": 5,
  "maxRps": 5
}
```

The target must be catalog, orders or shipping. Users can be one or two, duration five or ten seconds and maxRps an integer from one through five. Patterns are spike and ramp. The server chooses the route and port. The browser cannot supply a hostname, credentials or custom headers for the measured request.

A job response includes the ID, settings, timestamps, status, optional summary and failure message. The detail route also includes mode and samples. The summary includes counts, status codes, rate, latency values and elapsed time. A missing summary is normal before the first window.

### Response codes worth explaining

- **400** — malformed JSON or invalid UUID for the submission key.
- **401** — a required workspace cookie is missing or unknown.
- **403** — an origin or host check failed.
- **404** — the run is missing or belongs to another workspace.
- **409** — a different job is active or a submission key was reused with different settings.
- **413 / 415** — the request is too large or lacks the JSON content type.
- **422** — JSON parsed correctly, but the requested profile violates the allowed settings.
- **503** — the control API encountered a service problem. Distinguish this from a 503 in a target’s measured results.

## How data fits together

```text
workspaces                     runs                        samples
id (PK) ────────────────< workspace_id (FK)
token_hash                     id (PK) ────────────────< run_id (FK)
created_at                     submission_id               seq
                               profile, summary             metrics
                               status, timestamps           PK (run_id, seq)
                               worker_token, lease_until
```

Each workspace owns many runs. Each run owns many samples. A composite primary key means two runs can both have sequence 1, but the same run cannot store window 1 twice. Status and ownership live in ordinary columns because filters and constraints depend on them. JSONB stores grouped settings and metric snapshots. If an analytics query repeatedly filters a particular JSON field, consider a dedicated column or expression index.

### Read the history query

```sql
SELECT id, status, profile->>'target' AS endpoint,
       summary->>'finished' AS finished, summary->>'p95' AS p95_ms
FROM runs
WHERE workspace_id = $1
ORDER BY created_at DESC
LIMIT 20;
```

This simplified example illustrates a parameterized query. The value for $1 comes from the server’s workspace lookup. The history index starts with workspace_id and then created_at. A future high-volume implementation should use time and ID together for an unambiguous pagination boundary. The local implementation orders by creation time.

## Four failure cases

### 1. Two clicks happen at the same time

Checking for an active job in application code and inserting afterward would allow both callers to see an empty queue. A unique partial index enforces a single active row at commit time.

```sql
CREATE UNIQUE INDEX IF NOT EXISTS one_active_run ON runs ((1))
  WHERE status IN ('queued','running','stopping');
```

Every active row maps to the same constant. Only one can exist. Terminal rows fall outside the index so history can grow. The limit is global across local workspaces.

### 2. The insert succeeds but the browser loses the response

The unique pair of workspace and submission key identifies the original submission. On a uniqueness conflict the API looks up that pair and checks the profile. Matching input returns the original run. Different input returns 409. The run ID identifies the resulting resource. The submission key identifies the user action before a run ID is known. The UI keeps its retry key in memory, so after a full reload check history before submitting again.

### 3. A worker dies or another worker claims the same row

The claim uses a row lock and SKIP LOCKED. After claim, a token and lease guard writes. The worker renews that lease and reads stop status in the same query. If it exits unexpectedly the local launcher shuts down. On restart, recovery marks expired active jobs failed. The last committed windows remain visible. Replaying traffic after a crash could count the same operation twice.

### 4. A user refreshes while a window is saved

The publish query uses a data-changing common table expression. It updates the run only if the token and lease are valid. The returned ID feeds an insert into samples. Both writes belong to the same SQL statement, so they commit or fail together. The read query aggregates samples in sequence order in one statement. A refresh sees a consistent snapshot.

## Security and limits

A random cookie identifies the local workspace. PostgreSQL stores its SHA-256 digest. The cookie is HttpOnly and SameSite Strict. This arrangement gives a browser access to its own rows. It cannot recover an account or distinguish two people sharing one browser profile. Cookies are host-scoped, so keep this development setup on a trusted machine.

The server binds to loopback, checks the Host and Origin, limits body size and validates the profile twice. Node HTTP receives only a fixed local address and fixture port. It does not follow redirects. Simulated domain verification has no effect on live permissions.

Before a public deployment, design a real identity system, scoped roles, audit events, target-owner approval, network restrictions, data retention and separate database privileges. The managed development cluster uses its own privileged database owner. This version is intended for local learning.

[Next — interview questions](04-interview.md)
