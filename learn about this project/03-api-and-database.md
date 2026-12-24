# 3 · REST API and PostgreSQL

Read [api.mjs](../backend/api.mjs), [schema.sql](../backend/database/schema.sql) and [runs.mjs](../backend/database/runs.mjs) together. The route decides whether the request makes sense. The database determines which changes can commit together.

## REST contract

The prefix is /api/v1. Use the dashboard on the same local origin. The dashboard fetches targets first to establish a browser workspace.

| Request | Meaning | Expected result |
|---|---|---|
| GET /health | Check the database and worker | 200 when ready or 503 when unavailable |
| POST /password | Verify current password and save replacement | Rotates session on success |
| GET /account | Read the current workspace identity | Workspace UUID and username or null for guests |
| POST /register | Create a separate local workspace using username and password | New account session |
| POST /login | Verify credentials and rotate the session | One active session per username |
| POST /logout | End the account session using an empty JSON object | Back to the existing guest workspace |
| GET /targets | Open workspace and list built-in test routes | 200 with target IDs and descriptions |
| POST /runs | Submit the profile with an Idempotency-Key UUID | 202 for new work, 200 for an identical retry |
| GET /runs | Read newest reports for this workspace | Array of at most 20 summaries |
| GET /runs?before=UUID | Fetch the previous page | Rows older than that run |
| GET /runs/:id | Read one run and its ordered windows | One live report or 404 |
| POST /runs/:id/stop | Request cancellation with an empty JSON object | Updated report, possibly still stopping |

A sample request body for POST /runs follows. The first five fields are required. The limits object is optional. All POSTs need application/json.

```json
{
  "target": "orders",
  "users": 2,
  "pattern": "ramp",
  "duration": 5,
  "maxRps": 5,
  "limits": { "p95": 300, "errorRate": 5 }
}
```

The bundled target IDs are catalog, orders and shipping. For your own API, set target to "custom" and add the required fields "url" and "authorized" with a full URL and boolean true. GET is the default. Writes require method, template and confirmedWrite set to true. See [request templates](06-live-and-render.md). Users can be one or two, duration five or ten seconds and maxRps an integer from one through five. Patterns are spike and ramp. The URL is stored in the run profile. Credentials, query strings, fragments and custom headers are excluded.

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
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

This simplified example illustrates a parameterized query. The value for $1 comes from the server’s workspace lookup. The history index starts with workspace_id and then created_at. The page cursor uses both creation time and ID to order tied timestamps.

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

The browser first opens a guest workspace. [accounts.mjs](../backend/accounts.mjs) also supports a separate local account. Registration stores a random salt and a key derived with Node’s scrypt. Login derives the key again and compares the bytes with timingSafeEqual. At most ten login or registration attempts per minute share one installation. Only one password operation can run at a time. This limit resets on restart.

A successful login creates a random session token. A new login replaces the previous one. The server rejects expired sessions after 12 hours. Sign-out expires the session and clears its cookie. The guest cookie remains available. The browser sends an expected workspace name with live requests to detect changes, while the server obtains the actual identity from the cookie.

A random cookie identifies each workspace. PostgreSQL stores its SHA-256 digest. The cookie is HttpOnly and SameSite Strict. This arrangement gives a browser access to its own rows. It cannot recover an account or distinguish two people sharing one browser profile. Cookies are host-scoped, so keep this development setup on a trusted machine.

The native server binds to loopback, checks the Host and Origin, limits body size and validates the profile twice. The worker accepts loopback development endpoints and exact HTTPS URLs listed in approved-urls.local with DNS TXT ownership verification and public IPv4 resolution. It does not follow redirects. Simulated domain verification has no effect on live permissions.

Before production use, design a real identity system, scoped roles, audit events, target-owner approval, network restrictions, data retention and separate database privileges. The managed development cluster uses its own privileged database owner. This version is intended for local learning and bounded demos.

[Next — interview questions](04-interview.md)
