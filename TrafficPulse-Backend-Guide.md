# TrafficPulse backend implementation guide

> **Original design proposal.** The local backend has since been implemented. Follow the [current setup](README.md) and [code walkthrough](learn%20about%20this%20project/01-workflow.md) for actual commands, endpoints and limits.

**Node.js · Express.js · PostgreSQL**  
Design proposal for measuring an authorized staging API | Companion to the [project and skills guide](TrafficPulse-Guide.md)

The first release should answer one question reliably. **When a small, controlled workload hits our staging API, how many requests succeed, how long do they take and can we stop the test safely?**

Build one complete path first. Select an approved read-only endpoint, submit a short test, observe real responses, stop or finish the run and reopen its report after a browser refresh. Keep the existing simulator available for demonstrations. This document describes the proposed implementation. The backend folder currently contains only a placeholder.

## 1. What changes in TrafficPulse

Today [app.js](frontend/js/app.js) starts a browser timer and calls [Simulation.sample](frontend/js/simulation.js) to generate half-second windows. A live test needs an independent clock, a real HTTP client and durable state. Closing the tab must neither lose the results nor leave an unlimited workload running.

| Responsibility | Simulation mode | Live mode |
|---|---|---|
| Target | User enters a URL and the browser checks its format | User selects an endpoint approved by the project owner |
| Start | Browser creates an in-memory run | Express commits a queued run and returns its ID |
| Execution | Seeded formulas generate counts | A separate Node.js worker observes actual HTTP outcomes |
| Timing | The browser can fill missed windows | The worker records what happened. Missed work is never replayed to fill a graph |
| Results | Local history, up to 50 runs | PostgreSQL records summaries and time windows by project |
| Stop | Clear a browser interval | Persist cancellation, halt new requests and account for outstanding work |
| Percentiles | Weighted estimates of window percentiles | Percentiles from the combined measured durations |

## 2. Architecture and process boundaries

```text
  Browser dashboard
       |  start, stop, history, progress
       v
  Express API  --------------------> PostgreSQL
  identity, permissions,             targets, runs, samples,
  validation, reports                ownership and status
                                        ^       |
                         write results  |       | claim job, read stop flag
                                        |       v
                                   Node.js worker
                                   scheduler, HTTP client,
                                   timer and metrics
                                        |
                                        v
                               Approved staging fixture
```

**Express owns user decisions.** It determines who can run a test, which target is allowed and which settings are acceptable. It returns a run ID promptly. Holding the original HTTP request open for the entire test would make disconnects and retries difficult to interpret.

**The worker owns execution.** Start it as a separate Node.js process from the same repository. It has its own event loop, deadline and HTTP connection pool. A busy chart query should not directly delay request scheduling. Separate processes can still compete for CPU or network capacity, so measure worker health too.

**PostgreSQL owns durable state.** A queued row represents pending work. Both processes can read it after a restart. Use short transactions for admission, claiming and finalization. Never keep a transaction open while waiting on the target API.

**The target is a separate application.** A fixture is a service you control with predictable responses. Run it separately from the worker. On a shared laptop, results describe local behavior and resource contention. Use isolated staging infrastructure before drawing capacity conclusions.

## 3. Prepare the backend

### Step 1 — Create the Node.js project

From the repository root, use the following commands when implementation begins. They are setup instructions and have not been executed as part of this document.

```powershell
Set-Location backend
npm init -y
npm install express pg zod
npm pkg set type=module
npm pkg set "scripts.api=node src/api.js" "scripts.worker=node src/worker.js" "scripts.test=node --test"
```

Use a supported Node.js LTS release. Express handles routes, pg provides PostgreSQL connections and Zod checks incoming data. Node’s built-in HTTP client facilities and test runner are enough for a small first version. Axios is also familiar to you and can sit behind the same client interface. Choose one client and document its timeout, redirect and connection reuse behavior.

```text
backend/
  migrations/001_initial.sql     tables, constraints and indexes
  src/
    api.js                       Express setup and shutdown
    worker.js                    job claiming and recovery
    db.js                        pool and transaction helpers
    config.js                    validated settings and limits
    routes/runs.js               HTTP requests and responses
    services/runs.js             authorization and state transitions
    repositories/runs.js         parameterized SQL
    runner/scheduler.js          profile, deadlines and cancellation
    runner/client.js             one approved HTTP operation
    runner/metrics.js            counters, windows and distribution
    reports/serialize.js         public response and export fields
  test/
    fixture.js                   controlled test service
    metrics.test.js              known inputs and expected statistics
    lifecycle.test.js            database and worker integration
```

### Step 2 — Configure the environment

Create a development database such as trafficpulse_dev and a separate test database. Run migrations with a schema owner. Give the API and worker their own restricted database roles. Keep credentials outside Git. Include only placeholder values in an example environment file.

| Setting | Purpose | Suggested development value |
|---|---|---|
| DATABASE_URL | Connection string for that process | Local development database with the appropriate role |
| PORT | Express listener | 3000 |
| MAX_ACTIVE_RUNS | Overall admission limit | 1 across the installation |
| MAX_USERS / MAX_RPS | Outstanding work and request starts per second | 2 users and 5 starts per second |
| MAX_DURATION_MS | Hard limit on new work | 10000 |
| REQUEST_TIMEOUT_MS | Deadline covering one entire operation | 1000 |
| SAMPLE_MS | Width of a chart window | 500 |

These are conservative example values for a dedicated fixture. Use the lower of the operator limit and the target owner’s approved budget. Refuse startup on invalid or missing essential limits. Keep the simulator’s 500-user option independent of live limits.

## 4. Define the data model

### Step 3 — Create tables and constraints

Use UUIDs for externally visible IDs, timestamptz for recorded times, integers for counts and milliseconds for elapsed measurements. Store the effective settings on each run. Editing a target later must not rewrite historical results.

| Table | Core columns | Rule |
|---|---|---|
| projects | id, name | A project groups targets and reports |
| memberships | project_id, user_id, role | Unique pair. Viewer reads, operator runs, owner approves |
| targets | id, project_id, name, origin, path, method, revision, expires_at, enabled, limits | Only owners configure targets. Start with one fixed GET path |
| runs | id, project_id, target_id, target_revision, created_by, idempotency_key, settings, status, created_at, started_at, finished_at | Unique submission key per project and creator |
| runs, continued | worker_token, lease_until, stop_requested_at, failure_reason, summary | Only the current worker can publish results |
| run_samples | run_id, seq, elapsed_ms, window_ms, users, started, completed, failed, timed_out, cancelled, p50_ms, p95_ms, p99_ms, max_ms | Primary key (run_id, seq). One immutable row per window |
| run_events | run_id, occurred_at, actor_id, event_type, details | Record approvals used, start, stop and failure without secrets |

Use a composite foreign key from runs(project_id, target_id) to a unique targets(project_id, id) pair. This prevents a run referencing another project’s target. Add checks for positive duration, nonnegative counts and allowed states. Index runs by (project_id, created_at DESC) for history and queued rows by created_at for claiming.

For a single active installation-wide run, enforce admission in PostgreSQL so simultaneous API requests cannot both pass a preliminary check.

```sql
CREATE UNIQUE INDEX one_active_run ON runs ((1))
WHERE status IN ('queued', 'running', 'stopping');

CREATE UNIQUE INDEX one_submission
ON runs (project_id, created_by, idempotency_key);
```

The first index deliberately allows only one active row across all projects. A second distinct submission receives a busy response. A repeated submission with identical settings returns its original ID. Check the submission key again after a uniqueness conflict. Reject reuse of the same key with different settings.

### Step 4 — Define the state machine

```text
queued  -----> running -----> completed
  |               |
  |               +---------> stopping -----> stopped
  |               |
  v               v
stopped         failed
```

Queued jobs can also fail when approval expires. A stopping job can fail if worker ownership is lost. Completed, stopped and failed are terminal states. Conditional updates prevent later callbacks from reversing them.

**Completed** means the planned schedule finished, even if the target returned errors. **Stopped** means an operator cancelled the run. **Failed** means the testing system could not finish reliably. Keep these outcomes separate so a target returning 503 does not become a misleading worker crash report.

## 5. Build the Express API

### Step 5 — Agree on the browser contract

Mount these routes under /api/v1. Authenticate every call and check membership on the requested project, including report downloads. Prefer serving the frontend and API from the same origin. For cookie sessions, include CSRF protection on state-changing requests.

| Method and path | Behavior |
|---|---|
| GET /projects/:projectId/targets | Return approved target IDs, display names and effective limits |
| POST /projects/:projectId/runs | Validate, reserve capacity and return 202 with the run ID |
| GET /projects/:projectId/runs | List paginated summaries ordered newest first |
| GET /runs/:id | Return settings, status, summary and last committed sequence |
| GET /runs/:id/samples?after=0 | Return windows with seq greater than the cursor, ordered ascending |
| POST /runs/:id/stop | Record cancellation or return the existing terminal state |
| GET /runs/:id/report | Return a cleaned final report with provenance and units |

**Example submission** — the dashboard generates a fresh Idempotency-Key for one click and reuses it if that network call is retried. The target ID below is illustrative.

```json
{
  "targetId": "8e53315b-2d25-4cb7-bdfe-f3bb6410f5eb",
  "pattern": "ramp",
  "users": 2,
  "durationMs": 10000,
  "maxRps": 5
}
```

**Example acceptance response**

```json
{
  "id": "d551745f-bce5-49bb-8a9f-773cc4d98570",
  "mode": "live",
  "status": "queued",
  "lastSeq": 0
}
```

### Step 6 — Implement admission in this order

1. Authenticate the caller and confirm operator access. Reject unknown fields, non-integers and unsupported profiles.
2. Look up the idempotency key for that caller and project. Return the original run for an identical retry.
3. Load the target inside the project. Check approval, revision, expiry, permitted method and path. A user-supplied URL, arbitrary header or request body is outside the first release.
4. Validate the settings against both server and target limits. Report invalid settings clearly so the user can correct them.
5. Insert the run and audit event in one transaction. Return 202 only after commit. Never start a second worker directly inside the route.

Use 400 for malformed input, 401 for missing authentication, 403 for insufficient permission, 404 for an inaccessible run, 409 for conflicting submissions or busy capacity and 422 for settings outside the approved range. Return stable error codes and a short user-readable message.

## 6. Implement the worker

### Step 7 — Claim and verify a job

The worker finds the oldest queued row and changes it to running in one transaction. The following SQL illustrates the claim. Bind a fresh worker token as $1 through pg. Keep all statements in a transaction on the same checked-out connection.

```sql
WITH candidate AS (
  SELECT id FROM runs
  WHERE status = 'queued'
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE runs AS r
SET status = 'running', worker_token = $1,
    started_at = now(), lease_until = now() + interval '5 seconds'
FROM candidate
WHERE r.id = candidate.id
RETURNING r.*;
```

If no row returns, wait before checking again. Recheck the approved target revision and expiry before the first request. Record the actual measurement start separately from claim time if preparation takes appreciable time.

Renew ownership regularly, for example once per second for a five-second lease. Check the worker token and unexpired lease on every write. If renewal fails, stop issuing requests and abort outstanding work. An expired run becomes failed after reconciliation. Do not automatically repeat partially executed traffic. A database lock protects records, while the worker’s local deadline and isolated network controls limit actual execution.

### Step 8 — Execute a small controlled workload

Start with a fixed, read-only fixture returning a known response. A virtual user represents one sequential stream of work. Each waits for its current operation to finish before starting another. This is a closed workload. When the service slows down, the achieved request rate can fall.

1. Set a monotonic start time and deadline. Use elapsed time for durations and wall-clock timestamps for report dates.
2. For a spike, enable both example users immediately. For a ramp, enable one for the first five seconds and the second for the remaining five seconds.
3. Apply a shared pacing limit across all users. At five starts per second, space starts by at least 200 ms. A free user still waits for permission. Skip missed slots after a delay.
4. Before each start, check the deadline, cancellation, ownership and target approval. Keep redirects disabled. Use an isolated worker with network access limited to the approved fixture. Never grant the browser direct control over where the server connects.
5. Measure from immediately before dispatch until the response body is consumed within a size limit. Record status and elapsed time. Treat timeout, transport error and operator cancellation as distinct outcomes. Disable automatic retries so each attempt has one outcome.
6. At the duration boundary, stop scheduling. Allow already-started operations to settle within their individual timeouts. Record drain time separately. On manual stop, abort outstanding operations promptly and count cancellations separately.

**Example limit check.** Two users with 800 ms responses can finish roughly 2.5 requests per second in steady state. Raising the rate ceiling to five cannot guarantee five completions. Display configured users, outstanding requests and observed RPS separately.

### Step 9 — Write measurements and finalize

Publish a window every 500 ms. Assign a completion to the window in which it finishes. Keep starts and completions separate because one request can span two windows. Write a partial final window with its actual width and label any drain windows. A window with no responses has zero completions and null latency.

| Metric | Calculation |
|---|---|
| Finished attempts | Successful responses + HTTP failures + timeouts + transport errors |
| Successful response | HTTP 2xx for the first fixture |
| Window throughput | Finished attempts divided by actual window seconds |
| Successful throughput | Successful responses divided by the same elapsed seconds |
| Error rate | 100 × (HTTP failures + timeouts + transport errors) ÷ finished attempts. Undefined when no attempts finished |
| HTTP latency | Record durations for complete HTTP responses, including non-2xx responses. Report timeouts and transport errors separately |
| p95 | Sort valid durations and select position ceil(0.95 × count), counting from one |
| Outstanding | Started minus finished attempts minus cancelled attempts |

At the proposed limits, at most 50 operations start in ten seconds. Retain their durations in memory for exact run percentiles. Compute each window independently and compute the final percentiles from all valid durations. Never average window p95 values. For longer tests, consider a mergeable histogram and record its precision.

Commit each window and its running summary together. At completion, persist the final window, totals, terminal state and finish time atomically. Guard the operation with the worker token and current state. If cancellation already won the race, finish as stopped. A recovered failed run retains committed windows and marks its report incomplete.

## 7. Walk through one complete run

The following numbers are illustrative acceptance criteria for a controlled example. They are not measured TrafficPulse results.

| Time | What happens |
|---|---|
| Before launch | An owner approves a fixed staging GET endpoint. The operator selects two users, ten seconds and a five-starts-per-second ceiling. |
| Submit | Express records a queued row. The browser receives an ID and begins reading status. |
| Worker start | The worker claims the row, checks approval and starts the measurement clock. |
| 0.5 seconds | The first window is committed as sequence 1. The browser requests samples after sequence 0. |
| 5 seconds | The second user becomes eligible. Both users share the same rate limit. |
| 10 seconds | Scheduling ends. Assume all 40 started operations have already settled and no drain is needed. |
| Final report | 37 successes, two HTTP 503 responses and one timeout. No cancellations. |

The report shows **4 finished attempts/s**, **3.7 successful responses/s** and **7.5% errors**. There are 39 complete HTTP durations because the timeout has no complete response. The p95 is the 38th sorted duration. Its value in milliseconds cannot be derived from counts alone.

If the operator presses Stop at second four, Express records stopping. The worker observes the flag, halts scheduling, aborts pending operations and commits partial results. The browser waits for the terminal state before declaring the test stopped. Use the observed interval for rates and label the report partial.

## 8. Connect the existing frontend

### Step 10 — Add a live adapter

1. Add a Simulation / Live choice to [index.html](frontend/index.html). In live mode, replace free-form target entry with approved targets. Hide demo verification and unsupported editing options.
2. In [workspace.js](frontend/js/workspace.js), validate settings against the returned target limits. Display the server’s rejection if approval changes while a draft is open.
3. Add frontend/js/live.js with createRun, getRun, getSamples and stopRun. Use Fetch or Axios. Keep the active run ID so a reload can recover progress after an authorization check.
4. In [app.js](frontend/js/app.js), branch at start and stop. Live mode calls the API. Only simulation mode invokes Simulation.sample. Keep the Stop button in a pending state until the server confirms the result.
5. Poll roughly once per second with one request cycle outstanding. Append windows in sequence order and ignore duplicates. Advance the cursor only after processing a contiguous batch. Fetch remaining windows after receiving a terminal status. A lost connection should display stale data with a reconnect message.
6. Adapt the response for [charts.js](frontend/js/charts.js). Convert elapsed_ms to elapsed seconds, map each percentile to milliseconds and leave null-latency gaps visible. Extend the time axis for drain windows or show them separately.
7. Update JSON, CSV and [share.js](frontend/js/share.js). The existing JSON export hardcodes simulation=true. Replace that assumption with the actual mode. Include sample units, elapsed time, outcome definitions and partial status. Omit credentials, internal origins and response bodies.

Keep local simulation history separate from server reports. For comparisons, require matching mode and explain any differences in endpoint revision, method, load profile, duration or latency definition. A faster p95 alongside many timeouts can indicate that only the quickest responses finished.

## 9. Verify the system before enabling live mode

### Step 11 — Test failure paths as deliberately as success

| Test | Expected result |
|---|---|
| Known durations from 1 through 100 ms | Nearest-rank p50, p95 and p99 return 50, 95 and 99 ms |
| Fixture responds with 200, 503 and a timeout | Three finished attempts, two failures and two HTTP latency observations |
| Two simultaneous submissions | One active run. An identical retried request returns the original ID |
| Two workers claim one row | Only one worker receives ownership and starts work |
| Target approval revoked before execution | Job fails without contacting the fixture |
| Stop before claim and stop during a slow response | Queued run sends nothing. Active run settles with no outstanding operations |
| Worker crashes or loses database access | New starts cease on loss of ownership. Recovery marks partial data incomplete without replay |
| Browser refresh or duplicate sample response | Same run resumes on screen. Counts and graph points remain unique |
| Another project requests the report | No settings, samples or report data are disclosed |
| Fixture logs compared with worker counters | Every received request has a traceable attempt. Explain any client failures before receipt |

Use a fake clock for scheduler tests, a disposable PostgreSQL database for transaction tests and a controlled HTTP fixture for end-to-end checks. Keep the existing simulation suite running. Before trusting measurements, inspect worker CPU, event-loop delay, database write lag and actual request start times. If the worker falls behind, flag the report as limited by the generator.

### Step 12 — Release in small milestones

| Milestone | Demonstration required before moving on |
|---|---|
| 1. Database and API | Create, read and cancel a queued run with no network execution |
| 2. Worker lifecycle | Claim a job, publish synthetic progress, recover after restart and reject duplicate ownership |
| 3. Controlled HTTP measurement | Run one fixture operation, verify elapsed time and classify all failure types |
| 4. Bounded profiles | Verify actual start spacing, maximum outstanding work, deadline and cancellation using fixture logs |
| 5. Dashboard | Refresh mid-run, reopen history, inspect a chart point and export an accurately labeled report |
| 6. Staging pilot | Obtain owner approval, verify network restrictions and emergency stop, then compare a short run with target logs |

## 10. Why start with these technologies

**Node.js** lets you reuse JavaScript and your existing asynchronous programming skills. It suits a small, I/O-focused worker. **Express.js** gives the dashboard a familiar REST interface. **PostgreSQL** stores permissions, job state and reports transactionally. Keeping the first queue in PostgreSQL avoids another service while only one run is admitted.

Add server-sent events if polling becomes too slow or expensive. Consider a dedicated queue if scheduling and retry management grow complex. Evaluate a specialized load engine before attempting larger workloads, distributed timing or advanced traffic models. The API, authorization and report format can remain stable if the execution engine changes.

**Recommended first pull request** — create the schema, target list and create/read/stop routes, with integration tests for duplicate submission and project isolation. This gives the dashboard a working contract before any real requests leave the worker.

### Implementation references

Review [PostgreSQL row locking and SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html) when implementing the claim transaction. Use [Node.js performance measurement APIs](https://nodejs.org/api/perf_hooks.html) for elapsed time and event-loop monitoring. Consult the [OWASP SSRF prevention guide](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) when designing destination restrictions and network isolation.
