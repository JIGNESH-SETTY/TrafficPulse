# Learn about TrafficPulse

If you have ten minutes, run the demonstration below, read the five code excerpts in [the walkthrough](01-workflow.md) and practice explaining why a completed test can contain failures. You should be able to describe one request from a click to a database row.

## Learning path

| Time | Read | What you should be able to do |
|---|---|---|
| 10 minutes | [Workflow and code](01-workflow.md) | Draw the architecture and follow a run through five functions |
| 15 minutes | [Metrics and experiments](02-metrics.md) | Calculate RPS, failure rate and P95, then explain the graph |
| 15 minutes | [API and PostgreSQL](03-api-and-database.md) | Explain duplicate clicks, database constraints and worker recovery |
| 20 minutes | [Interview questions](04-interview.md) | Answer technical questions with trade-offs and evidence |
| 10 minutes | [Demo and debugging](05-demo.md) | Give a short demonstration and make a small change yourself |

For installation use the [project README](../README.md). The fastest way to understand the application is to run it while reading.

## A 30-second explanation

> TrafficPulse is a local API performance lab. The simulation studio lets me explore traffic patterns without contacting the entered URL. In live mode a Node worker sends real HTTP requests to my own approved GET endpoint or a bundled service. Express handles the dashboard and PostgreSQL stores the job and its measurements. I can refresh the page, stop a test, compare reports and explain how the numbers were calculated.

Follow that with a concrete observation. For example, try the orders endpoint and point out the 503 responses. Say how many you saw in your run.

## A one-minute demo

1. Open Live tests. Show the catalog profile with two users and five starts per second. Explain that one setting controls outstanding requests and the other controls how frequently they start.
2. Click Run live test. Explain that Express accepts a job and returns its ID. The worker continues independently.
3. Switch the timeline to P95, inspect a time window and refresh. Explain why PostgreSQL can restore the report.
4. Show the orders endpoint and its performance targets. Every seventh attempt returns 503, so you can verify the error count. A completed run can include errors.
5. Open Simulation studio. Point to the simulation label before discussing 500 users. The high-volume graph is generated mathematically.

## What your current skills cover

You know Node, Express, Axios, REST, PostgreSQL, MySQL and jQuery. Start with the parts that extend those skills.

- **Node** — understand a child process, monotonic time, asynchronous I/O and cancellation. Explain why a separate worker is helpful even though Node can handle concurrent network requests.
- **Express and REST** — trace a 202 response, retry a submission safely and distinguish a run ID from an idempotency key.
- **SQL** — read the unique partial index, row lock and atomic result write. Explain the failure each prevents.
- **Axios experience** — transfer your understanding of requests and errors to browser Fetch and Node HTTP. Look at how a timeout differs from a 503.
- **jQuery experience** — compare delegated click handlers with native addEventListener. Follow the selected report from state to HTML and SVG.

## Four honest boundaries

- Custom GET requests can reach development APIs and explicitly approved HTTPS endpoints. The [setup guide](../README.md#test-your-own-api) explains the limits.
- Guest history depends on a browser cookie. Local accounts have separate live history, accessible by signing in again. There is no password recovery or multi-user role system.
- Real HTTP latency includes local scheduling overhead. The bundled target shares a process with Express. Your own API runs separately. Do not quote these results as a production benchmark.
- The simulator and the live worker use different calculations. Keep their reports separate.

## How to prepare for questions about tools

Describe how you actually built and reviewed the project. If you used AI, explain where it helped and which checks you performed yourself. Avoid guessing a percentage. A stronger answer is a demonstration you can reproduce, such as predicting the error count, changing the fixture behavior and updating its test. Only claim work you have completed.

## Running your own tests and hosting a demo

[06 · Request templates, DNS verification, account recovery, Docker and free Render deployment](06-live-and-render.md)
