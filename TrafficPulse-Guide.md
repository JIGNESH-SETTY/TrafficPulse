# TrafficPulse | Skills, architecture and development guide

> **Historical snapshot.** This guide explains the early simulator. For the current project, start with the [study guide](learn%20about%20this%20project/README.md). The live backend is now implemented.

**Your starting point** · Node.js, Express.js, Axios, REST APIs, PostgreSQL, MySQL and jQuery  
**Project snapshot** · 17 December 2026 · Browser simulator with a proposed path to live testing

**Start with the simulation engine.** You already know how to build an API and store its results. The new challenge is deciding what a performance result means, updating it while a test runs and explaining how much confidence a reader can place in it. You can learn all three with the existing JavaScript code before adding a server.

[1. Skills](#1-your-skills-and-learning-priorities) · [2. Project](#2-what-trafficpulse-does) · [3. Architecture](#3-current-architecture) · [4. Workflow](#4-how-a-run-works) · [5. Worked example](#5-read-a-real-output-from-the-simulator) · [6. Backend design](#6-a-possible-backend-for-authorized-testing) · [7. Build plan](#7-build-and-learning-plan) · [8. Stack choices](#8-why-this-stack-and-when-to-change-it)

## 1. Your skills and learning priorities

### What you can reuse

| Skill you know | Where it transfers | What to practice next |
|---|---|---|
| Node.js | Run the engine without a browser and write repeatable tests. | Separate time, randomness and application state so tests finish without waiting for a timer. |
| Express.js | A future API could accept a test, return an ID and expose its status. | Design a background job that survives the HTTP response and supports cancellation. |
| Axios | You understand request options, headers, bodies and failure handling. | Distinguish an HTTP error response from a timeout. Keep dashboard API calls separate from workload execution. |
| REST APIs | The request editor models methods, URLs, headers and JSON. | Model the test run itself as a resource with a lifecycle. |
| PostgreSQL and MySQL | Either can represent users, projects, runs and samples. | Practice constraints, transactions and queries that compare runs without double counting. |
| jQuery | Selectors, events, forms and updating elements all transfer. | Trace native DOM calls, event delegation, CSS classes and the values held in JavaScript between renders. |

These priorities reflect what the project requires. If you can pass a checkpoint below, move on without repeating that topic.

### What to learn next, in order

1. **Performance metrics and workload design.** Learn concurrency, requests per second (RPS), latency distributions, percentiles, throughput limits and errors. Checkpoint — explain why doubling active users can increase latency while throughput barely changes.
2. **Browser state and timing.** Learn the event loop, timer delays, object references, deep copies and rendering from a single run object. Checkpoint — stop a test, edit the draft and prove the old result stays unchanged.
3. **Repeatable tests.** Practice seeded randomness, boundary values and assertions that hold for every sample. Checkpoint — reproduce the numbers in section 5 and add a test that catches an extra sample.
4. **Charts and browser storage.** Learn SVG coordinates, Canvas drawing, JSON serialization and field redaction. Checkpoint — trace one chart value back to its sample and identify which request fields survive a reload.
5. **Only for a live service** — learn background jobs, bounded concurrency, cancellation, server-side authorization, network isolation and accurate latency aggregation. Checkpoint — demonstrate a stopped job against a controlled fixture and show that a duplicate job delivery cannot start a second run.

## 2. What TrafficPulse does

TrafficPulse lets a developer explore how an API or webhook might behave under different demand patterns. You configure a request, choose a load profile, watch the graphs evolve and compare the report with another run. A collection keeps related request templates together. History keeps completed and stopped runs available for review.

Imagine an orders API before a sale. You want to explain the difference between 20 shoppers arriving together and 20 shoppers arriving gradually. Create two runs with the same duration and target. Change only the profile. Watch the active-user curve first, then throughput and latency. The ramp has fewer active users early on, so a smaller total is expected and says little about service quality.

**What the results establish.** The simulator shows how its mathematical model responds to demand. It sends no test requests to the entered URL. The endpoint, method, headers and body give the request context, while the engine calculates numbers from the profile, duration, user count, sample position and seed. Switching from GET to POST cannot reveal a slow database write here. Real capacity, uptime and release decisions require measurements from an authorized environment.

## 3. Current architecture

The application runs in one browser page. The backend directory contains only a placeholder. There is no Express process, SQL database or Axios dependency in the current run path. Node.js provides a separate way to execute the engine tests.

```text
Browser
  Request editor and tabs                 workspace.js
           | validated draft
           v
  Run controller and timer                app.js
           | create once, sample every 0.5 simulated seconds
           v
  Simulation engine                       simulation.js
           | updates the current run in memory
           +----> Summary and detail panels      app.js
           +----> Interactive SVG graphs         charts.js
           +----> Redacted history               localStorage
           +----> JSON / CSV downloads           app.js
           +----> Anonymous PNG card             share.js
```

### Where to read and where to make changes

All paths below are relative to [frontend](frontend/).

| File | Responsibility | Start here when… |
|---|---|---|
| [index.html](frontend/index.html), [styles.css](frontend/css/styles.css), [launch.css](frontend/css/launch.css) | Page structure, controls, responsive layout and launch styling. | A field is missing or a panel breaks on mobile. |
| [workspace.js](frontend/js/workspace.js) | Tabs, collections, request editing, validation and quick comparison. | A tab loses edits or malformed JSON is accepted. |
| [app.js](frontend/js/app.js) | Coordinates the draft, run timer, controls, reports, history, domains and exports. | The Stop button, history or download behaves incorrectly. |
| [simulation.js](frontend/js/simulation.js) | Inspects URLs, creates independent runs and generates samples. | A metric or user curve looks wrong. |
| [charts.js](frontend/js/charts.js) | Turns samples into SVG paths and handles point inspection and series visibility. | The data is correct but a plotted point is misplaced. |
| [share.js](frontend/js/share.js) | Draws the result card with Canvas and creates its caption. | A shared image needs a new metric. |
| [launch.js](frontend/js/launch.js) | Launch preview and walkthrough. The original motion.js was retired in the homepage redesign. | Onboarding needs work. |
| [simulation.test.js](frontend/tests/simulation.test.js) | Exercises the engine using Node’s built-in test runner. | You change a formula or add a load profile. |

### The four objects to keep straight

- **Draft** holds what you are editing. It can change as you type or switch tabs.
- **Run** holds a deep copy of the submitted configuration, a seed, start time, status, counters and samples. Copying nested header arrays protects older runs from subsequent edits.
- **Sample** describes one half-second window. Its count, failures and latency estimates belong to that window. The run accumulates counts across windows.
- **Saved record** contains a cleaned configuration and the associated data for persistence. A saved request is a reusable template. A history entry also carries the outcome.

The scripts share browser bindings and load in the order listed in index.html. This keeps setup small but makes dependencies less obvious. For example, the submit handler in app.js calls validate() from workspace.js. When debugging, follow the function call across files. If the controller grows, extract functions for report calculations and storage before considering a framework migration.

## 4. How a run works

1. **Prepare a request.** Open a tab, select a method, enter an example URL and choose the user count, duration and pattern. A spike uses the requested user count immediately. A ramp increases it across the entire duration.
2. **Check the inputs.** The workspace checks the target, user count, header names and nonempty JSON bodies for non-GET requests. Simulation.inspect rejects malformed URLs and several local or reserved targets. The demo allows up to 20 users on an unverified domain and 500 on a demo-verified domain. Verification is simulated and establishes no ownership.
3. **Create the run.** On submit, start() checks that no run is active, validates the draft and calls Simulation.create with a random seed. The controller disables editing and changes the action to Stop. The status begins as Running.
4. **Advance the clock.** Every 500 ms the controller calculates how many samples should exist from elapsed wall time. If the browser delayed the callback, a loop fills missing windows until it catches up or completes. A delayed render can therefore show several new points at once.
5. **Generate the sample.** Simulation.sample calculates active users, a capacity estimate, fluctuations, latency and failures. The model introduces extra pressure above 145 users. That threshold is a design choice in the formula, with no evidence about the target server. The engine updates totals, peak throughput and the latest 24 error examples.
6. **Render and finish.** The controller refreshes the summary and charts. At the configured duration the engine marks the run Completed. Manual cancellation marks it Stopped. Both paths clear the interval, restore editing and put the run at the front of history. The app retains up to 50 runs.
7. **Review the outcome.** Compare two runs in chronological order. Higher RPS and lower latency can be favorable under equivalent conditions. Check elapsed time, workload and failure rate together. A stopped run has less time to accumulate requests. A change from 1% to 2% errors is an increase of one percentage point.

### What gets saved or shared

| Destination | What remains | Practical implication |
|---|---|---|
| Browser storage | Runs, saved requests, domains and groups under tp.data. Query strings, bodies and most header values are removed from persisted configurations. | Reloading may require re-entering fields. Clearing site data can erase history. |
| JSON | A report marked as simulated with method, URL without query, load profile, samples and results. | Inspect paths and test names before distributing a report. |
| CSV | Time-series values for analysis. | Plot elapsed time against RPS or latency in a spreadsheet. |
| PNG | An anonymous visual summary with metrics and load profile. | Use it for a demo when the URL and request details should stay out of the image. |

Use fictional values in the editor. Redaction does not make every field anonymous. A customer identifier embedded in a URL path can remain after removing the query string.

## 5. Read a real output from the simulator

From the TrafficPulse root, run the existing tests and then launch the example below in PowerShell. The second command calls the same simulation functions as the browser. It advances 10 simulated seconds immediately and makes no network requests.

```powershell
node --test frontend/tests/simulation.test.js

node -e "const s=require('./frontend/js/simulation'); const r=s.create({...s.defaults,users:20,duration:10,pattern:'ramp'},39,0); while(r.status==='Running') s.sample(r); console.log(r.samples[9],r.total,r.failed,r.avg,r.peak,r.p95)"
```

All 10 existing tests passed during preparation. They cover URL checks, both profiles at multiple durations and loads, metric relationships and configuration independence. They do not exercise browser controls or storage.

| Observation from seed 39 | How to interpret it |
|---|---|
| 20 samples over 10 seconds | Two half-second windows per second. Array index 9 is the tenth window. |
| 10 active users at 5 seconds | Ramp users equal the target multiplied by elapsed time divided by duration, rounded up. Here 20 × 5 ÷ 10 gives 10. |
| 61 requests in that window | 61 ÷ 0.5 gives 122 RPS. This is a rate, so adding RPS values would overcount total requests. |
| 1,382 total and 9 failures | 1,373 successes. The error rate is 9 ÷ 1,382 × 100, approximately 0.65%. |
| 138 average RPS and 288 peak RPS | The app rounds 1,382 ÷ 10 to 138. Peak is the highest individual window rate. |
| 113 ms p95 in window 10 and 114 ms for the run | The first value is generated for one window. The second combines estimates across all windows, weighted by request count. |

**Why the percentile calculation matters.** In measured data, p50 is the median and p95 describes the latency at or below which about 95% of observations fall. Imagine 100 requests taking 10 ms each, followed by 100 taking 1,000 ms each. Averaging the two window p95 values gives 505 ms. Sorting all 200 observations puts the 190th request at 1,000 ms. The simulator uses the weighted estimate for display. A live implementation should calculate percentiles from individual durations or a merged distribution such as a histogram.

**Try one change.** Replace ramp with spike and keep seed 39. At five seconds you should see 20 users instead of 10. Holding the seed fixed helps isolate the effect of the profile. Ordinary browser runs choose a fresh seed, so repeated runs can vary.

## 6. A possible backend for authorized testing

This section is a design proposal. Build it only if TrafficPulse needs shared history or measured results. A useful first milestone is to save simulation reports through Express while retaining the browser engine. Add a separate execution service once the product needs live measurements.

```text
Browser dashboard  -- create / stop / read -->  Express API
        ^                                          |
        | progress events                          | persist and authorize
        +------------------------------------------+
                                                   v
                                           PostgreSQL jobs
                                                   |
                                            isolated worker
                                                   |
                                      approved test fixture only
```

### How the pieces cooperate

1. The dashboard submits a profile and an approved target ID to POST /runs. Express authenticates the user, checks project access and limits, stores a queued run and returns HTTP 202 with its ID. The browser can disconnect without owning the job.
2. A worker claims a queued job transactionally so two workers cannot start it together. It rechecks approval, runs a bounded test against a controlled fixture and records counts and latency distributions. Start with a fixture you own and explicit limits on duration, concurrency and request rate.
3. The dashboard reads GET /runs/:id for the latest state. Start with polling. If frequent updates become important, GET /runs/:id/events can stream server-sent events (SSE). After reconnecting, retrieve missed samples by sequence number.
4. POST /runs/:id/stop requests cancellation. The worker stops scheduling work, handles outstanding requests within a timeout and saves the final state. Repeating a stop request should leave the same outcome. Record worker failure separately from a completed test with HTTP errors.

### Suggested relational model

| Table | Important fields | Why it exists |
|---|---|---|
| projects and memberships | project_id, user_id, role | Determine who can run or read tests. |
| targets | id, project_id, approved_origin, verified_at, expires_at | Bind a run to an approved environment with a review date. |
| runs | id, target_id, mode, profile, status, started_at, ended_at, totals | Preserve the submitted settings and distinguish simulated from measured results. |
| samples | run_id, sequence, elapsed_ms, count, failed, latency_histogram | A unique key on run_id and sequence prevents duplicate windows after a retry. |

Keep authorization on the server. Restrict worker network access to approved destinations, reject unexpected redirects, keep credentials out of reports and provide a global stop control. The browser’s demo domain list cannot grant live access. Display the run mode prominently and prevent comparisons that silently mix measured and simulated values.

## 7. Build and learning plan

Work through these milestones in order. Each has a concrete outcome you can demonstrate.

| Milestone | Build or practice | Completion check |
|---|---|---|
| 1 · Understand the engine | Run section 5. Add a fixed-seed test comparing spike and ramp at the midpoint. | Both have 20 samples at completion. The midpoint user counts are 20 and 10. |
| 2 · Learn the UI lifecycle | Trace submit, start, render and finish. Add a successful-request counter derived from total minus failed. | It reads 1,373 for the example, resets on the next run and freezes on Stop. |
| 3 · Verify saved data | Use dummy headers, a query and a JSON body. Save, reload and inspect the exported report. | Explain every removed field and verify that editing a draft leaves the previous report intact. |
| 4 · Extend the simulator | Add a stepped ramp with four equal time periods. Update the profile selector, labels, engine, comparison and tests. | For 20 users over 10 seconds, each five-sample block shows 5, 10, 15 and 20 users respectively. Existing tests still pass. |
| 5 · Optional shared history | Add Express and one SQL database. Store cleaned simulation reports and fetch them by project. | A second authorized session can reopen the same report. An unrelated project cannot read it. |
| 6 · Optional live testing | Add job ownership, isolation, measurement and cancellation using a controlled fixture. | Demonstrate a denied target, a stopped run, a worker failure and a completed run with known delays. |

**Best first contribution** — add the fixed-seed test. It teaches the difference between user count and request rate, uses Node.js skills you already have and gives you a reliable check before touching the interface.

## 8. Why this stack and when to change it

The current stack fits a single-browser simulation. The proposed backend deliberately reuses tools you know. These are engineering recommendations based on the code and your experience. The repository does not document the original author’s reasons for every choice.

| Decision | Why it fits TrafficPulse | When an alternative earns its cost |
|---|---|---|
| Native JavaScript, HTML and CSS | The existing forms, timers and events already use browser APIs. Your jQuery experience transfers directly. Adding jQuery would introduce a second way to update the same elements. | Consider React or Vue when several screens duplicate state handling and reusable components would simplify updates. |
| SVG charts and Canvas export | SVG supports inspectable lines and series. Canvas produces a downloadable card. The 120-second test generates only 240 points per series. | Consider Chart.js for standard charts or D3 for richer custom interactions when maintaining axes, zoom and tooltips becomes substantial work. |
| JavaScript and node:test | The same simulation logic runs in the browser and in fast unit tests without an application server. | Add TypeScript when shared API contracts grow. Add Playwright for browser flows that engine tests cannot observe. |
| localStorage today | A small local history needs no account or database setup. | IndexedDB suits larger offline datasets. A server database suits cross-device history, project access and retention rules. |
| Node.js and Express for a future API | You already know the language and routing model. The API mainly validates, coordinates and returns results. | NestJS can help a larger team standardize modules. Go or Java can be evaluated for a worker if profiling shows a bottleneck or the team already operates those services. |
| PostgreSQL for shared history | Runs, targets and samples have clear relationships. SQL supports constraints and comparisons. PostgreSQL can also hold a variable profile in JSONB. | MySQL is equally reasonable if already deployed. Choose one. MongoDB merits consideration if reports are mostly independent documents with few relational queries. |
| Fetch or Axios for dashboard calls | Fetch is built into the browser. Axios is familiar to you and useful for shared client configuration. Neither is needed to generate the current simulation. | For actual load generation, evaluate a dedicated runner such as k6 against a controlled fixture before building a custom engine. A request client alone does not define scheduling, pacing or metric accuracy. |
| Polling, then SSE if needed | Progress mostly moves from server to browser. Standard HTTP covers start and stop. | WebSockets make sense if both sides require frequent messages, such as collaborative live controls. |
| SQL job records initially | A small worker pool can share one source of truth for ownership and status. | Evaluate Redis and BullMQ when delayed retries, queue management or worker coordination justify another service. |

**Where to spend your time** — learn to interpret metrics, test the model and trace browser state first. Those skills carry over even if the UI framework or backend language changes. With your existing Express and SQL experience, the biggest step toward live testing is learning how to control and measure a workload reliably.
