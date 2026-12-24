# 5 · Demonstration and debugging

## Before the interview

Run npm test from the project root. Start the app with npm start and use the address it prints. Keep [the schema](../backend/database/schema.sql), [scheduler](../backend/runner/execute.mjs) and [metrics](../backend/runner/metrics.mjs) open. Run a catalog test in the same browser you plan to present from. Keep a JSON export as a backup and identify it as a previous run if you use it.

## A three-minute demonstration

**0:00–0:30 — Explain the two modes.** Move the homepage slider. Point out the Simulation label. Open Live tests and identify the local endpoint. Briefly explain why real HTTP testing uses a controlled service.

**0:30–1:00 — Make a prediction.** Choose orders, two users, five starts per second and five seconds. A maximum of 25 attempts can begin. If 21–25 complete normally, expect three HTTP 503 results. The exact total depends on timing.

**1:00–1:30 — Inspect an outcome.** Open the timeline and switch to P95. Expand Inspect time windows. Point out a window with an error. Divide the failures by finished attempts. Explain how the job can show completed despite the failures. Select Targets missed in Live history, then clear the filter before comparing reports.

**1:30–2:00 — Prove persistence.** Refresh and reopen an earlier run. Use Compare on the other row. Explain that the endpoint changed and this is a comparison of two behaviors, not evidence that a release got faster.

**2:00–2:30 — Explain the backend.** Point at the active-run index, the scheduler’s launch condition and the percentile function. Describe one failure each prevents.

**2:30–3:00 — Show cancellation.** Start shipping and stop it early. Explain the brief stopping state, the final counters and why an operator cancellation should not count against the target.

## A change you can own and explain

Practice this in a separate working copy. The exercise is intentionally small enough to review completely.

1. Read [fixture.mjs](../backend/fixture.mjs). Predict how the results would change if orders returned 503 every sixth attempt instead of every seventh.
2. Find every place that mentions the old interval, including [the target description](../backend/runner/profiles.mjs) and [the integration test](../backend/test/workflow.test.mjs).
3. Change the fixture first and run npm test. Depending on the number of starts, sixth and seventh intervals can sometimes produce the same count. Explain why that makes a test weak.
4. Improve the test by checking specific attempt numbers against the local fixture. For the new interval, attempts five, six and seven should yield 200, 503 and 200.
5. Update the description and expected count. Restart the app, run the test yourself and write down the results. Revert the practice changes if you want to keep the original demo behavior.

This exercise shows how a requirement moves through the service, UI copy and test suite. Be ready to explain the change without reading a prepared answer.

## Debug one symptom at a time

| Symptom | Check first | Reason |
|---|---|---|
| npm cannot find the project | Current directory contains package.json | The scripts run from the repository root |
| initdb or pg_ctl cannot be found | PostgreSQL server tools and PG_BIN | The local launcher needs server binaries, not only a SQL client |
| Address already in use | Open the existing app or choose another PORT | Avoid starting two copies against one private cluster |
| No live endpoints | Use the URL printed by npm start, then Refresh | A static preview server cannot serve the live API |
| Live history looks empty | Same account or guest browser profile, host and cookie | localhost and 127.0.0.1 can have different workspace cookies |
| A second run is rejected | Check the active job and retry key | One test can occupy the shared fixture |
| A run looks stuck | Check the server terminal, then reload | The worker can finish while the dashboard is disconnected |
| A live latency value is blank | Look for timeouts or an empty window | A percentile needs at least one complete response |
| Studio shows huge RPS | Verify the mode and profile | Simulation uses generated values and larger user counts |
| Tests fail during setup | Check that port 15440 is available and no other suite is running | Integration tests use a separate private cluster |

## Self-check

Close the guide. Draw the diagram on paper. Explain how a double click, an HTTP 503, a database failure and a cancelled request appear differently. Then open the code and verify each answer. If one answer feels vague, repeat that specific experiment.

[Back to the learning path](README.md)
