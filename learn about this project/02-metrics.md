# 2 · Understand the numbers

Open [the metrics code](../backend/runner/metrics.mjs) while reading. Every number on the live report comes from an attempt or a clock reading.

## Start with one request

Imagine a request leaves the worker at 200 ms and its response finishes at 520 ms. Its latency is 320 ms. The request is still pending at 500 ms. It belongs to the next window because the graph counts completions.

| Term | Plain meaning | Example |
|---|---|---|
| Concurrency | Maximum number of requests that can be in progress together | Two user slots allow two unfinished requests |
| Start rate | Upper limit on how frequently requests begin | Five starts/s means a minimum gap of 200 ms |
| Throughput | Finished attempts divided by elapsed seconds | 25 finished in 5.19 seconds gives about 4.82 RPS |
| Latency | Time from dispatch to the end of the HTTP body | A 55 ms fixture delay can measure 65 ms after overhead |
| Error rate | Failed attempts divided by finished attempts, times 100 | Three failures in 24 finishes gives 12.5% |
| Drain time | Time after scheduling ends until the last attempt settles and the worker finalizes measurements | A five-second schedule can last 5.19 seconds |

**Important distinction.** Throughput here includes failed attempts. To describe useful work, calculate successful responses per second separately. For example, 24 finishes with three failures over six seconds gives four finished attempts/s and 3.5 successful responses/s.

### Why a chart can show six RPS with a five-start limit

Suppose three responses finish in one half-second. The dashboard scales the window to one second, giving 3 ÷ 0.5 = 6 RPS. Two could have started in an earlier window. A ceiling on starts does not limit the number of responses that finish together. Short final windows can look especially noisy. Use the run summary for the average.

## Outcomes and accounting

| Outcome | Finished? | Failed? | Included in HTTP latency? |
|---|---|---|---|
| HTTP 200 | Yes | No | Yes |
| HTTP 503 | Yes | Yes | Yes |
| Deadline exceeded | Yes | Yes | No |
| Transport failure | Yes | Yes | No |
| Operator cancelled | No | No | No |
| Pending | No | No | No |

Two checks to remember are **started = finished + cancelled + pending** and **successful = finished − failed**. A terminal completed or stopped run should have no pending requests. A failed worker may leave an incomplete snapshot. A dash means no eligible value. Zero means something was measured and its value was zero.

## How to explain percentiles

Sort all complete HTTP durations in a run. For a fraction p, take position ceil(p × number of values), counting from one. JavaScript arrays start at zero, so the code subtracts one.

```js
const percentile = (fraction) =>
  durations[Math.ceil(durations.length * fraction) - 1] ?? null;
```

With ten sorted durations of 50, 51, 53, 54, 60, 64, 66, 73, 80 and 450 ms, P50 is the fifth value, 60 ms. P95 is the tenth, 450 ms. P99 is also 450 ms. A small sample often makes high percentiles equal to the maximum. Avoid presenting that as a stable estimate of a rare event.

**Why not average window P95 values?** Suppose one window contains 100 responses at 10 ms and the next contains 100 at 1,000 ms. Averaging their P95 values gives 505 ms. The 190th sorted response across all 200 is 1,000 ms. The live worker retains individual durations, which is affordable with at most 50 starts. The browser simulator uses a weighted estimate and labels it as simulated.

**Why can P95 improve during a problem?** If slow requests time out, they disappear from the distribution of completed HTTP responses. Read the timeout count and error rate next to P95.

## Three experiments you can repeat

### A. Increase concurrency with the same start rate

Choose orders, one user, five starts/s and ten seconds. Repeat with two users. Inspect [fixture.mjs](../backend/fixture.mjs). Order lookups take roughly 320–440 ms before overhead. One user waiting around 400 ms can finish roughly 2.5 per second. Two slots can get closer to five. The scheduler can still fall short due to timing and the local machine.

### B. Predict the errors

Choose orders again. Record the final number of starts from JSON. If 24 starts all settle normally, attempts 7, 14 and 21 return 503. Expect three failures. If you see a different count, check for timeouts, transport errors and cancellations before blaming the formula.

### C. Find the missing latency

Choose shipping. Every fourth response is delayed for 1,200 ms. The client deadline is 1,000 ms. Compare the timeout count with the P95 reading. The long timed-out requests do not become 1,000 ms HTTP successes. In a window with no complete response the latency chart shows a gap.

## Fair comparisons

Keep the endpoint, method, duration, user count, pattern, rate limit and machine conditions fixed unless a particular variable is the subject of the experiment. Repeat runs before drawing a conclusion. A rise from 2% errors to 3% is one percentage point, or a 50% relative increase. The comparison screen uses percentage points. Never compare a simulated value with a measured value as if they were collected the same way.

[Next — API and PostgreSQL](03-api-and-database.md)
