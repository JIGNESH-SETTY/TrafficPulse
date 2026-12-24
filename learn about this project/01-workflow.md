# 1 · Follow a test from click to report

## Draw this first

```text
Browser
  Live form → Fetch → Express API ──────┐
  Report    ← JSON  ← Express API       │
                                        ▼
                                   PostgreSQL
                               workspaces, runs,
                                   samples
                                        ▲
                                        │ claim, renew, save
                                   Node worker
                                        │ HTTP, timed by worker
                                        ▼
                              Selected HTTP service
                           custom URL or bundled sample
```

There are two HTTP conversations. The browser asks Express to manage a run. The worker sends the measured requests to your API or a fixture with predictable responses. Refreshing the dashboard adds management requests. Those requests do not count toward the test.

### What starts first?

[backend/start.mjs](../backend/start.mjs) reserves the dashboard port, connects to PostgreSQL, runs the schema, starts the fixture on an available loopback port and forks worker.mjs. Forking creates a separate Node process. The parent passes the fixture port and database connection through the environment. Express serves the frontend so a single address works for HTML, scripts and JSON.

The fixture and Express share the parent process. The worker runs separately. PostgreSQL is a database server. These are three different responsibilities even on one laptop.

## How a URL becomes a live request

**Test URL live** copies the method, URL and pattern into the live form. The browser caps concurrency at two and resets the start rate to one per second. It requires confirmation before submitting. The API calls [destination.mjs](../backend/runner/destination.mjs) to validate the URL before accepting the job. The worker repeats validation just before execution.

For a hosted target, the server verifies the exact URL against the local file and checks DNS answers. [client.mjs](../backend/runner/client.mjs) uses the checked address for the connection and keeps the original hostname for HTTPS certificate checks. It never follows a redirect. It counts oversized responses separately. The worker sends no Studio authentication data or fixture attempt headers to custom targets.

## Five useful code readings

### 1. The browser sends a profile

Open [live/index.js](../frontend/js/live/index.js) and find form.onsubmit. Read the section around these lines.

```js
const profile = Object.fromEntries(new FormData(form));
const created = await startRun(profile, retry.key);
```

The select controls return strings. The handler converts users, duration and maxRps to numbers before submitting. A fresh UUID identifies one logical click. If the response is lost, the same profile can reuse its key. The form cannot send arbitrary destinations. The [browser client](../frontend/js/live/api.js) centralizes JSON requests and errors.

**Interview checkpoint.** Why validate on the backend if the menu already restricts input? A client can send JSON without using the menu. Express must validate it independently.

### 2. Express accepts a job

Read the POST /runs handler in [api.mjs](../backend/api.mjs).

```js
const profile = profileSchema.safeParse(req.body);
```

The [profile schema](../backend/runner/profiles.mjs) checks allowed values and rejects extra fields. The route also checks the submission UUID and the workspace. The submit function inserts a queued row. Express returns 202, meaning accepted for processing. A successful response at this stage says nothing about how the target will respond.

**Interview checkpoint.** If a browser loses the response after the insert, a repeated request with the same key and profile finds the original job. A new key represents a new request.

### 3. A worker takes ownership

Read [worker.mjs](../backend/worker.mjs) and claim in [runs.mjs](../backend/database/runs.mjs).

```sql
SELECT id FROM runs WHERE status='queued'
ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
```

This selection is nested inside an UPDATE. PostgreSQL locks a candidate and changes its status in one statement. Another claimant skips that locked row. An ownership token distinguishes this worker from any stale writer. The lease is a five-second deadline renewed during execution.

**Interview checkpoint.** The database lock lasts for one statement. The lease protects ownership after that statement commits. A slow HTTP response should never hold a row lock for the full test.

### 4. The scheduler decides when to send

Find execute and launch in [execute.mjs](../backend/runner/execute.mjs).

```js
if (!stopping && now < duration && now >= nextStart && busy < users) launch();
nextStart = sent + 1000 / profile.maxRps;
```

These lines come from two places in the file. The first checks four requirements. The run is still active, time remains, the rate budget allows another start and a user slot is free. The second schedules the next eligible start based on the actual send time. At five starts per second the gap is at least 200 ms. A late callback cannot create a burst to compensate.

The client reads the entire HTTP body before timing ends. A one-second deadline and a stop signal can interrupt the request. The clock uses performance.now() for elapsed intervals. The database uses timestamps for when an event happened.

**Interview checkpoint.** A virtual user is represented by capacity for one outstanding operation. It is neither an operating system thread nor a full browser session. This implementation does not model a shopper’s cookies or think time.

### 5. Measurements become a report

Read [metrics.mjs](../backend/runner/metrics.mjs), publish in [runs.mjs](../backend/database/runs.mjs) and showReport in [report.js](../frontend/js/live/report.js).

```js
const point = sample(attempts, ++seq, windowStart, now, users);
const summary = summarize(attempts, now);
```

A point contains completions for one interval. The summary describes the whole run so far. Every roughly half second the worker writes both in one database statement. The final write includes the terminal state. The browser reads the report about 600 ms after the previous poll finishes. It redraws the timeline and stops polling when the run becomes terminal.

The UI fetches the full snapshot because runs are short. JSON includes the settings, summary, status and time windows. CSV contains the live marker and numeric time series. Both exports use already-loaded data.

## What happens on Stop?

1. The dashboard sends a stop request for the current run.
2. A queued row becomes stopped immediately. A running row becomes stopping.
3. The worker checks the database roughly every 150 ms under normal conditions. It stops launching and signals pending requests to abort.
4. When all attempts settle, the final write records stopped. Cancelled requests have a separate counter.
5. If completion committed first, Stop returns the existing completed report. A terminal result stays terminal.

## How simulation works

[studio/run.js](../frontend/js/studio/run.js) starts a browser timer. [simulation.js](../frontend/js/simulation.js) clones the configuration, combines a seed with the sample number and generates the next point. If the browser delays a tick, the simulation can fill missing intervals because they are mathematical estimates. A live run cannot reconstruct traffic that never occurred.

[workspace.js](../frontend/js/workspace.js) tracks tabs and saved requests. [app.js](../frontend/js/app.js) holds shared helpers, local state and navigation. [events.js](../frontend/js/events.js) connects actions and initializes the page. The original Studio uses ordered classic scripts. The live workspace uses ES modules with explicit imports and shares the dialog helper. When changing script order, check initialization on both #studio and #live.

[Next — measurements and experiments](02-metrics.md)
