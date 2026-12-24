# 4 · Interview practice

Answer out loud before reading each explanation. In an interview, give the short answer first and then show one example. If you have not measured something, explain how you would measure it.

## Product and ownership

**1. What problem does TrafficPulse solve?**  
It helps developers see how request rate, concurrency and response time interact. A local service supplies known delays and failures, so the developer can check that the report is credible. Simulation mode allows a larger visual experiment without contacting a remote service.

**2. What makes the project more than a CRUD app?**  
Creating a run starts an asynchronous process with deadlines, cancellation, ownership, real HTTP timing and incremental reports. The hard part is keeping those results consistent during retries, refreshes and failures.

**3. Is the traffic real?**  
In Live tests, yes. A worker opens HTTP connections to an authorized API or the bundled service. The bundled responses have deliberately controlled behavior. The browser simulator uses formulas. Be specific about which screen and which numbers you are discussing.

**4. What is an interesting design decision?**  
A job can complete even if several requests return 503. The job status describes execution. The error rate describes target behavior. Combining the two would make it difficult to distinguish a broken runner from a service returning errors.

**5. How did you use AI?**  
Explain the actual division of work. Name the assistance you used for implementation, review or documentation. Then describe an experiment you personally ran and a decision you can defend. If you did not track time or contribution percentages, say so. Do not claim manual authorship for generated code.

## Node and HTTP

**6. Why Node.js?**  
The worker spends most of its time waiting for HTTP responses. Node can handle several outstanding operations through asynchronous I/O. Using JavaScript across the browser and backend also makes the data model easier to follow.

**7. Why fork a worker if Node already handles asynchronous requests?**  
A child process separates the scheduler’s event loop from the dashboard’s route handlers and JSON rendering. It adds process startup and coordination costs. Both processes still compete for CPU, and the test fixture shares the parent process with Express.

**8. Does each user get a thread?**  
No. The scheduler counts unfinished attempts. With two allowed slots it can start a second operation while the first is waiting. There are no real browser sessions or dedicated threads per virtual user.

**9. What is the difference between a spike and a ramp?**  
A spike enables all slots immediately. A ramp increases the available slots over time. A two-user, ten-second ramp opens its second slot after five seconds. With just one user both patterns allow the same concurrency.

**10. Why might the requested rate be missed?**  
The rate is a ceiling. Slow responses occupy all slots. Event-loop delays, database writes and machine load can also delay a start. The scheduler skips missed opportunities instead of sending a burst later.

**11. What kind of workload is this?**  
A bounded closed workload with an additional pacing limit. New work depends on a free slot. During a slowdown the generated rate may fall, so the test can underrepresent what would happen if clients kept arriving independently. This limitation is one reason to avoid production capacity claims.

**12. How are 503, timeout and cancellation different?**  
A 503 is a complete HTTP response with an error status. A timeout means the deadline elapsed without a complete response. Cancellation means the operator stopped an in-flight operation. Only the first contributes a complete HTTP duration.

**13. Why use performance.now()?**  
It measures elapsed time with a monotonic clock. The measurement interval should remain meaningful when a wall clock changes. PostgreSQL timestamps provide human-readable dates for reports.

**14. Why use the built-in HTTP client instead of Axios?**  
The worker needs a validated request, a completion event, a deadline and explicit status handling. Node HTTP provides those directly. Axios is useful for more complex shared client configuration. The browser uses Fetch for same-origin JSON calls.

## Express and SQL

**15. Why return 202 rather than 200 or 201?**  
The route accepts an asynchronous job whose result is pending. A 201 could describe creating a job resource, but 202 makes the pending work explicit. An identical retry returns 200 with the existing record.

**16. Is POST idempotent?**  
POST has no automatic retry guarantee. This API implements a narrower guarantee for a workspace, key and identical profile. The database prevents a second row with that pair.

**17. What is a race condition here?**  
Two callers can both read “no active run” before either inserts. The partial unique index resolves this at the database level. Show [schema.sql](../backend/database/schema.sql) and the concurrent submission test.

**18. What does SKIP LOCKED do?**  
A competing worker skips a row already locked by another transaction. That behavior fits a job queue. It would be wrong for a report that needs to include all matching rows.

**19. Why PostgreSQL over MySQL or MongoDB?**  
PostgreSQL supports the relational ownership model, partial unique index, locking and JSONB snapshots used here. MySQL can represent the same business model with different constraints. A document database would need another strategy for the cross-document active-run rule. Use the concrete queries to justify the choice.

**20. Why avoid Redis initially?**  
One job can be active and PostgreSQL is already required for reports. A second queue service adds another failure and deployment boundary. Evaluate one when delayed work, multiple workers or queue throughput becomes a measured problem.

**21. What does a transaction protect?**  
The final summary, window and status must agree. A single data-changing SQL statement makes those writes atomic. Network operations stay outside database transactions, avoiding long-held locks.

**22. Can one browser read another browser’s report by guessing a UUID?**  
The API uses both the UUID and workspace ID in its query. A different workspace receives 404. UUIDs make identifiers difficult to guess, while the ownership condition enforces isolation.

**23. How is SQL injection reduced?**  
Request values are passed as parameters. The identifiers interpolated in the query are fixed by the source code. Input validation complements parameterization. Do not concatenate arbitrary client strings into SQL.

## Results, frontend and testing

**24. How do you calculate P95?**  
Sort completed HTTP durations, take ceil(0.95 × count) and convert to a zero-based index. With 20 values use the 19th. Explain that timeouts are counted separately and small samples have limited precision.

**25. Why does P95 matter more than an average sometimes?**  
A few unusually slow requests can disappear in an average. P95 describes the slower end of the distribution. It still cannot describe the worst case alone. Review P99, maximum and errors too.

**26. Why can a five-second run finish after five seconds?**  
Scheduling ends at the deadline. Outstanding requests can settle until their own timeout. The elapsed time used for throughput includes that drain period.

**27. What is the complexity of the metrics code?**  
Summarizing n attempts scans them and sorts at most n durations. That costs O(n log n) time per summary and O(n) memory. The code repeats the calculation for each window. The cap of 50 attempts keeps it practical. At larger scale use incremental counts and a mergeable latency distribution.

**28. Why poll instead of WebSockets?**  
Short runs produce small reports and the browser only needs periodic updates. The dashboard waits for one request to finish before scheduling another. Server-sent events are a reasonable future option for frequent one-way progress updates. WebSockets are useful if both sides continuously exchange messages.

**29. Why vanilla JavaScript?**  
The existing application already has DOM controls, SVG charts and native events. The live feature uses small modules. A component framework could become helpful if the shared state and repeated views grow. The existing classic Studio scripts still depend on load order.

**30. What did you test?**  
Point to [metrics tests](../backend/test/metrics.test.mjs), [integration tests](../backend/test/workflow.test.mjs) and [simulation tests](../frontend/tests/simulation.test.js). Discuss one invariant, one race and one real network result. The integration suite uses actual PostgreSQL and HTTP. It invokes worker functions directly. Browser and forked-process behavior also need end-to-end checks.

**31. What would you change first for production?**  
Start with access control and approved test environments, isolate the target and generator, then measure generator capacity and reliability. Add secure credential handling, audit logs, monitoring, retention and operational controls. High-volume testing requires separate validation of measurement accuracy.

**32. What limitation did you discover?**  
One example is that a half-second window may show six completions per second while the scheduler allows only five starts per second. Explain the boundary effect and show the underlying window table. Another is that deleting the workspace cookie loses access to live history.

**33. Can the test complete and still miss its performance targets?**

Yes. A local orders run finished 23 attempts with 20 HTTP 200s and three HTTP 503s. That is 3 ÷ 23 × 100 = 13.04% errors. P95 was 455 ms. Both exceeded the saved targets of 5% and 300 ms. The worker completed normally. Your next run may give different timings.

**34. What happens if a report is incomplete?**

[checks.mjs](../backend/runner/checks.mjs) skips stopped and failed runs, old profiles without limits and runs without finished attempts. A completed run with only timeouts has no HTTP P95. It cannot pass the latency check. The error threshold uses the unrounded fraction so 1 out of 3 errors exceeds a 33.33% limit.

**35. How does the dashboard know whether the worker is available?**

The worker sends a message to the launcher after successful database operations. The API checks the age of the latest message and queries PostgreSQL. A five-second gap makes the worker unavailable. This is a readiness check, while the lease on a specific run prevents a stale worker from publishing results.

**36. Can a user change accounts without losing guest results?**

Yes. Each account gets a separate workspace row. The guest session remains in its own cookie. On logout the server invalidates the account session. Refreshing the live view then loads the guest reports. Simulation data stays in browser storage and is shared by people using that browser profile.

**37. How did you verify the requests reached a separate application?**

A browser check entered a temporary books API URL in Studio. The API independently logged ten GET requests. TrafficPulse recorded ten HTTP 200 responses over the ten-second run. Compare these counts in your own demo and use your actual measurements.

**38. What stops a URL from redirecting the runner somewhere else?**

The client records the original status and never follows redirects. For hosted endpoints the server requires an exact approved URL and checks DNS TXT ownership and public IPv4 answers. The worker connects to the validated address. The permission checkbox records the user's confirmation. It does not prove domain ownership.

[Next — demo and debugging](05-demo.md)
