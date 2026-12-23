# TrafficPulse

A local API performance lab built with Node.js, Express, PostgreSQL and browser JavaScript. Use **Live tests** to measure real HTTP responses from the bundled service. Use **Simulation studio** to explore larger workloads without sending traffic.

## Run locally

Install Node.js 22.13+ and PostgreSQL server tools. Development was verified with Node 24 and PostgreSQL 18 on Windows. From the project root run

```powershell
npm ci
npm start
```

Open [TrafficPulse](http://127.0.0.1:3030). Use the printed address consistently because cookies belong to a host. Press Ctrl+C in the server terminal to stop. Once packages are installed, only npm start is needed. Opening index.html directly leaves live mode unavailable.

The launcher finds PostgreSQL under the standard Windows installation directory or on PATH. For a custom installation set PG_BIN to the folder containing initdb and pg_ctl. It starts a private cluster under .trafficpulse/data on loopback port 55439 with a generated password. The installed PostgreSQL service is left alone. Keep .trafficpulse private and out of Git.

You may instead set DATABASE_URL in your shell to a **dedicated empty development database** with schema creation rights. Startup creates the project's tables and indexes in that database. PORT changes the web port. Use environment variables directly. There is no .env loader.

## First demonstration

1. Open [Live tests](http://127.0.0.1:3030/#live) and run the catalog with the defaults.
2. Inspect the timeline and switch to P95. Open the time windows to check the numbers.
3. Choose orders and repeat. Every seventh attempt receives HTTP 503. Compare the two reports and identify the change in endpoint.
4. Refresh, reopen an older report and download JSON or CSV. Workspace access depends on the browser cookie.
5. Visit [Simulation studio](http://127.0.0.1:3030/#studio) to explore up to 500 simulated users. Its domain verification and metrics are demonstrations.

## Code map

| Location | Purpose |
|---|---|
| [backend/start.mjs](backend/start.mjs) | Starts the app, fixture, database connection and worker |
| [backend/api.mjs](backend/api.mjs) | Local workspace identity and REST routes |
| [backend/database](backend/database) | Schema, PostgreSQL operations and private cluster launcher |
| [backend/runner](backend/runner) | Profile validation, scheduling, HTTP timing and statistics |
| [backend/worker.mjs](backend/worker.mjs) | Job claiming, ownership and recovery |
| [backend/fixture.mjs](backend/fixture.mjs) | Controlled catalog, order and shipping responses |
| [frontend/js/live](frontend/js/live) | HTTP client, UI state, graphs, comparison and exports |
| [frontend/js/studio](frontend/js/studio) | Simulation editor, run controls, reports, domains and history |
| [frontend/js/simulation.js](frontend/js/simulation.js) | Deterministic simulation engine |
| [Study materials](learn%20about%20this%20project/README.md) | Walkthrough, calculations, interview questions and demo script |

## Check the project

- **npm test** runs Node tests including HTTP and database integration. It requires local PostgreSQL tools even when DATABASE_URL is set. The suite starts its own cluster under .trafficpulse/test on port 55440 and clears only its test tables. Run one suite at a time.
- **npm run format** formats JavaScript, HTML and CSS with Prettier.
- The two original TrafficPulse guides describe the initial simulator and a design proposal. The study folder documents the running version.

## Scope

Live tests only reach three fixed local GET routes. One active job is allowed, with 1–2 users, up to 5 starts per second and 5 or 10 seconds of scheduling. Responses can drain for another second. Results include scheduling and local machine effects. This app has browser-specific workspaces and no public account system. Keep it on loopback. Do not expose it to the internet or treat local results as production capacity.
