# TrafficPulse

<img width="953" height="367" alt="image" src="https://github.com/user-attachments/assets/100a04df-c8be-4241-870d-727eb910b25d" />


TrafficPulse is a small API performance testing app built with Node.js, Express, PostgreSQL and browser JavaScript. Run a test, inspect response times and errors, then compare the report with a previous run.

| What you want to do | Where to start |
|---|---|
| Try the app without an API or account | [Run the built-in demo](#run-your-first-test) |
| Measure real requests to your own API | [Run locally with Node.js](#option-1-nodejs-and-postgresql), then [test your API](#test-your-own-api) |
| Explore up to 500 simulated users without sending requests | Open **Test studio → Simulate** after setup |
| Set up authenticated requests or deploy a demo | [Templates, DNS verification and Render](learn%20about%20this%20project/06-live-and-render.md) |

## Get the project

Clone the repository, or extract the project ZIP and open a terminal in the folder containing `package.json`. Skip the Git commands if you already have the files.

```sh
git clone https://github.com/JIGNESH-SETTY/TrafficPulse.git
cd TrafficPulse
```

Choose **one** setup below. Both use port 3000 by default.

## Option 1. Node.js and PostgreSQL

Choose this option to test an API running on your computer.

1. Install Node.js 22.13 or later with npm. Node.js 24 is recommended.
2. Install PostgreSQL **server tools** including `initdb` and `pg_ctl`. A database GUI alone is insufficient. The launcher detects standard Windows installations. On other systems, put the tools on your PATH or set `PG_BIN` as shown under [Troubleshooting](#troubleshooting).
3. From the project folder, run these commands as a regular user.

```sh
npm ci
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) when the terminal prints **TrafficPulse ready**. Keep the terminal open. Press **Ctrl+C** to stop. On future visits, run `npm start` again. No separate frontend or worker command is needed.

The first launch creates a private PostgreSQL cluster under `.trafficpulse/data` on port 15439 and generates a password. You do not need to create tables or enter your existing PostgreSQL password. Keep `.trafficpulse/` private. Deleting it removes the local database and saved reports.

<details>
<summary>Use an existing PostgreSQL database or change the web port</summary>

Set `DATABASE_URL` only if you want to supply your own dedicated development database. The app creates tables and indexes at startup, so the database user needs schema creation rights. The native launcher reads shell variables directly and does not load a .env file.

For example, to change the web port in PowerShell, run the following before opening the app.

```powershell
$env:PORT = "3100"
npm start
```

On macOS or Linux use `PORT=3100 npm start`. Follow the printed address and change the port in the links below accordingly.

</details>

## Option 2. Docker Compose

Choose this option for the bundled examples or approved remote APIs. Docker runs both the app and PostgreSQL. Localhost inside the container refers to the container, so use Option 1 for APIs on your computer.

1. Start Docker with Docker Compose installed.
2. Create a file named `.env` beside `compose.yaml`. Add the line below, replacing the placeholder with a long random hexadecimal password. Keep the same password while reusing the database volume. Keep this file out of Git.

```dotenv
PULSE_DB_PASSWORD=replace_with_random_hex
```

Start the services from the project folder.

```sh
docker compose up --build
```

Open [TrafficPulse](http://127.0.0.1:3000). To stop, press **Ctrl+C** and run `docker compose down`. The named volume keeps your database between starts.

## Run your first test

1. Open [Live tests](http://127.0.0.1:3000/#live) and select **GET /catalog**. No sign-in or external API is required.
2. Keep the defaults of two users, instant spike, five seconds and five starts per second. Click **Run live test**.
3. Look for HTTP 200 responses and occasional slower requests. Switch the timeline to P95, then open a time window to inspect it.
4. Repeat with **GET /orders**. Compare the status codes and error rate. The example deliberately returns a 503 on every seventh attempt.
5. Reopen a report from history. Download **JSON** for the report and target evaluation or **CSV** for the time windows.

| Built-in endpoint | Expected behavior | What to look for |
|---|---|---|
| `GET /catalog` | Every fifth response takes longer | P95 can be higher than the median |
| `GET /orders` | Every seventh response returns 503 | A completed run can fail its targets |
| `GET /shipping` | Every fourth response exceeds one second | Timeouts increase errors without producing HTTP status codes |

### Read the results

- **P95** is the time by which at least 95% of measured HTTP responses arrived. It includes HTTP errors. Timeouts have no measured response duration.
- **Error rate** is the percentage of finished attempts that failed. Non-2xx responses, timeouts and transport failures count. Cancelled attempts are excluded.
- **Requests per second** measures finished attempts over elapsed time. The starts-per-second setting is a ceiling. Slow responses can keep both users busy and reduce throughput.

The default targets are **P95 ≤ 300 ms** and **errors ≤ 5%**. You can change them before starting. A completed run with no measured responses misses the latency target. Stopped and failed runs remain ungraded.

## Test your own API

Only test systems you own or have explicit permission to test. Start with a read-only route and a small workload.

1. Start your API in another terminal. Check that its endpoint works independently. The example below assumes your API serves `http://localhost:4000/api/products`.
2. Open [Test studio](http://127.0.0.1:3000/#studio), select **GET**, paste your endpoint and click **Test URL live**. Alternatively, select **Custom URL** directly in Live tests.
3. Set **Users** to 1, **Duration** to 5 seconds and **Starts / sec** to 1. Leave **Request template** blank for a simple GET.
4. Confirm permission and select **Run live test**. Compare the report with your API access log. This profile schedules at most five requests.

**Simulate** and **Ctrl+Enter** in Studio generate synthetic results. Use **Test URL live** to measure your server.

### Other request types

| Request | Required setup |
|---|---|
| Local GET | Use `localhost`, `127.0.0.1` or `[::1]` on a development port from 1024 to 65535, excluding TrafficPulse ports. |
| Authenticated GET, custom headers or query parameters | Copy [requests.example](requests.example) to `requests.local`. Match the workspace ID, URL and method. Enter the template name in Live tests. |
| POST, PUT, PATCH or DELETE | Use a matching server template and confirm repeated writes. Use disposable test data. Stopping a run cannot undo changes. |
| Public HTTPS endpoint | Approve the exact URL and verify DNS ownership. The hostname must resolve to public IPv4 addresses and use port 443. |

URLs appear in saved reports. Keep credentials out of paths and template names. Put query parameters, bearer tokens, API keys, headers and JSON in the server template. See the [step-by-step configuration guide](learn%20about%20this%20project/06-live-and-render.md) before sending authenticated requests or writes.

### Live test limits

One job runs at a time across the installation. Each run allows 1–2 users, up to 5 starts per second and 5 or 10 seconds of scheduling. Each response has a one-second deadline and a 1 MiB limit. Redirects are recorded without following them. Custom requests use a new connection each time, so connection setup affects latency. These short runs are useful for comparisons and demonstrations. They cannot establish production capacity.

## Accounts and saved reports

Guests can run the examples immediately. Choose **Sign in → Create account** to access a separate workspace from another browser on the same installation. Use 3–32 letters, digits or underscores for the username and 12–128 characters for the password.

The latest login stays active for up to 12 hours. Click your username to change your password or sign out. Signing out restores the original guest history. Simulation drafts and preferences stay in the browser.

## Troubleshooting

Start with the [health check](http://127.0.0.1:3000/api/v1/health). A healthy app returns HTTP 200 and the following response.

```json
{"database":"ready","worker":"ready"}
```

| Symptom | What to check |
|---|---|
| npm cannot find package.json | Open a terminal in the extracted project folder containing that file. |
| PostgreSQL tools are missing | Set `PG_BIN` to the folder containing both executables. In PowerShell, try `$env:PG_BIN = "C:\Program Files\PostgreSQL\18\bin"` with your installed version, then run `npm start`. On Linux or macOS, try `export PG_BIN="$(pg_config --bindir)"` if pg_config is available. |
| Address already in use | Stop the duplicate app or change `PORT`. The native database also needs port 15439. |
| Live tests stay offline | Open the printed HTTP address instead of opening index.html directly. Check the terminal and refresh after startup. If the worker exited, restart the app. |
| Connection refused on your API | Check the target port and confirm the API is running on the worker’s machine. Use native Node.js for a localhost target. |
| Custom run returns 403 or 422 | Check owner access on Render, permission, URL approval, DNS verification and template matching. Read the response message for the specific failure. |
| History appears empty | Use the same account or guest browser and hostname. Cookies for localhost and 127.0.0.1 are separate. |

## Development and deployment

| Command | Purpose |
|---|---|
| `npm test` | Runs frontend, backend and database tests. Requires local PostgreSQL tools even with DATABASE_URL set. Uses a separate cluster on port 15440. Run one suite at a time. |
| `npm run format` | Formats JavaScript, HTML and CSS with Prettier. |
| `npm run reset-password -- username` | Lets the database operator reset an account in a private terminal. Verify the database first. The command prints a new password and expires the previous session. |

For a hosted demo, follow the [Render deployment guide](learn%20about%20this%20project/06-live-and-render.md) and review [render.yaml](render.yaml). Hosted custom tests require the configured owner account. Guests can still try the built-in examples. Keep the native development server on loopback.

## Code map

| Location | Purpose |
|---|---|
| [backend/start.mjs](backend/start.mjs) | Starts the app, fixture, database connection and worker |
| [backend/api.mjs](backend/api.mjs) | Local workspace identity and REST routes |
| [backend/accounts.mjs](backend/accounts.mjs) | Guest access, account registration, sign-in and session rotation |
| [backend/runner/checks.mjs](backend/runner/checks.mjs) | Evaluating measured results against saved targets |
| [backend/database](backend/database) | Schema, PostgreSQL operations and private cluster launcher |
| [backend/runner](backend/runner) | Profile validation, scheduling, HTTP timing and statistics |
| [backend/worker.mjs](backend/worker.mjs) | Job claiming, ownership and recovery |
| [backend/fixture.mjs](backend/fixture.mjs) | Controlled catalog, order and shipping responses |
| [frontend/js/live](frontend/js/live) | HTTP client, UI state, graphs, comparison and exports |
| [frontend/js/studio](frontend/js/studio) | Simulation editor, run controls, reports, domains and history |
| [frontend/js/simulation.js](frontend/js/simulation.js) | Deterministic simulation engine |
| [Study materials](learn%20about%20this%20project/README.md) | Walkthrough, calculations, interview questions and demo script |
