# 06 · From a local request to a Render demo

## Start with one read

1. Run npm start from the project root. Visit [Live tests](http://127.0.0.1:3000/#live). First run Product catalog to check that the database, worker and report view work together.
2. Start your own development API separately. In Test studio choose GET, paste a complete URL such as http://localhost:4000/api/items and choose **Test URL live**. The example assumes your API implements this route.
3. Use one user, one start per second and five seconds. Confirm permission. Compare the target’s access log with the run’s response counts. Five requests is the scheduling ceiling for this example. A busy user can miss starts.
4. Check the status breakdown before interpreting p95. A fast 401 can look excellent on a latency graph while every request fails. A timeout has no HTTP status. A redirect is recorded once and the next location is never called.

Studio simulation uses generated numbers. Only the live worker makes these measured requests. Its localhost is the machine running Node. A Render container cannot reach your laptop through localhost.

## Send an authenticated request or a write

Use disposable data in a dedicated test environment. Even a five-second POST can create several rows. Cancelling cannot undo earlier writes. An HTTP timeout can occur after the target committed a change.

1. Sign in and select Custom URL in Live tests to copy the workspace ID. Copy [requests.example](../requests.example) to requests.local in the project root. Replace the placeholder with that UUID.
2. Adapt the example below. Remove unused fields. Use a short-lived credential with minimal access. Keep the file private. Never put a token in the URL, template name, screenshot or Git.
3. Choose Custom URL, the matching method and exact URL, then enter create-test-item as the template name. Confirm permission and repeated writes. Start with the smallest run. Check the receiving service and remove test records afterward.

```json
{
  "create-test-item": {
    "workspace": "replace-with-account-uuid",
    "method": "POST",
    "url": "http://localhost:4000/api/items",
    "query": { "preview": "true" },
    "headers": { "X-Environment": "test" },
    "bearer": "replace-with-test-token",
    "json": { "name": "Disposable test item" }
  }
}
```

The target must implement any preview behavior. The parameter alone offers no protection. For X-API-Key authentication use the apiKey property. Header values and query values are strings. Supported custom headers are Accept, Accept-Language, If-Match and X-* names. JSON is limited to 64 KiB. GET accepts an optional template without JSON. POST, PUT, PATCH and DELETE each require a matching template and explicit confirmation. Live requests use the server template for these settings. The browser simulation editor does not transfer credentials.

## Follow one job through the code

| Step | Read | What happens |
|---|---|---|
| 1 | [Live form](../frontend/js/live/index.js) | Sends method, URL, template name, consent and load settings. A new submission gets a UUID so retrying the same submission can be recognized. |
| 2 | [Express](../backend/api.mjs) | Checks identity, worker readiness, input and destination. On Render only the configured signed-in owner can submit custom jobs. |
| 3 | [PostgreSQL](../backend/database/runs.mjs) | Saves the profile and workspace. The worker claims a job. Template credential values stay outside the report. The base URL remains visible. |
| 4 | [Worker](../backend/runner/execute.mjs) | Rechecks the destination and loads the matching [template](../backend/runner/templates.mjs). Changing a template while queued can change the outgoing request. Use versioned names and keep them stable until completion. |
| 5 | [HTTP client](../backend/runner/client.mjs) | Connects to the checked address, keeps the original HTTPS hostname, times the response and enforces one second and 1 MiB limits. |
| 6 | [Metrics](../backend/runner/metrics.mjs) | Aggregates outcomes. The UI reads saved windows and the final summary. One job, two concurrent users, five starts per second and ten seconds are the upper bounds. |

## Approve an HTTPS endpoint you control

For a remote target use HTTPS on port 443. Use a hostname under your control with public IPv4 records. Confirm you have permission from the API and hosting operators. A DNS record demonstrates domain control. It cannot grant contractual permission.

1. Generate a fresh challenge with `node -p "require('crypto').randomBytes(24).toString('hex')"`. Set PULSE_DNS_TOKEN to the resulting lowercase hex string in the server environment before startup. In PowerShell use `$env:PULSE_DNS_TOKEN = 'your-generated-value'`.
2. For https://api.example.com/items publish a TXT record at _trafficpulse.api.example.com containing `trafficpulse=your-generated-value`. Replace the example domain. Some DNS dashboards append the zone automatically. Keep the record available during tests. This challenge is public and must never double as a password.
3. Add the exact URL on its own line in approved-urls.local or PULSE_APPROVED_URLS. Omit query, credentials and fragment. The worker appends any template parameters later. Wait for DNS propagation.
4. Submit a small GET. A 422 may indicate a missing approval, mismatched template, stale TXT record or nonpublic DNS address. Inspect the returned message. Both Express and the worker perform the checks. No control of DNS means this hosted target cannot be enabled through this workflow.

## Deploy a free demo on Render

1. Review the changes and push the project to your GitHub repository. Include [render.yaml](../render.yaml), [Dockerfile](../Dockerfile) and the [checks workflow](../.github/workflows/check.yml). Exclude .trafficpulse, .env and *.local. GitHub Actions runs tests and builds the image. Pushes to main also produce an image archive. Check the Actions result.
2. In Render choose **New → Blueprint**, connect the repository and select the branch containing render.yaml. Review both plans as Free before applying. The Blueprint links PostgreSQL through DATABASE_URL and sets PULSE_HOSTED. One web service runs Express and its child worker. No separate worker service is needed. Auto-deploy is configured to wait for checks.
3. Open the assigned HTTPS onrender.com address. Use this hostname because the app checks Render’s RENDER_EXTERNAL_URL. Visit /api/v1/health and confirm database and worker both say ready. Open Live tests and run the catalog. Guests can run examples and use the shared job slot. Custom testing starts locked.
4. Create an account on the deployed site. Copy its workspace UUID. Under the web service’s Environment settings set PULSE_OWNER_ID to this UUID. Set PULSE_DNS_TOKEN and PULSE_APPROVED_URLS as above. For templated requests set PULSE_TEMPLATES to the entire JSON object with the hosted workspace UUID and exact HTTPS URL. Store this privately in Render. Save and redeploy.
5. Verify in a private browser that guests cannot submit a custom job. Sign in as owner and check a small permitted GET against the target’s logs. A 403 suggests an origin or owner mismatch. A 503 means the worker is unavailable. Check logs and health before retrying.

[Render’s free plan](https://render.com/docs/free) spins down the web service after 15 idle minutes. Open it before a demo and allow time to wake. Both processes sleep together. Free PostgreSQL expires after 30 days. Set a reminder well before day 30. Export reports for interviews. To preserve accounts and history, arrange a database migration before expiry. Use pg_dump from an authorized connection and verify a restore into a separate database. External database connections are disabled in the Blueprint. Report exports alone cannot restore accounts. Treat this deployment as a short-lived demo. Public registration, shared capacity and growing history still need operational controls for production.

## Local Docker and account recovery

For Docker Compose save a separate random hex password as PULSE_DB_PASSWORD in a private .env file. Keep the same value for the lifetime of the database volume. Run `docker compose up --build` and open port 3000. Stop with `docker compose down`. The volume holds the database. Use native npm start when testing a localhost API. Compose does not copy local templates into the image.

Click your username and choose Change password. The current password is required. A successful change replaces the salt, derived key and session. If locked out, the database operator can run `npm run reset-password -- username` in a private terminal connected to the correct database. Without DATABASE_URL this acts on the native local cluster. The command prints a random password and expires the existing session. Change it immediately after login. There is no email recovery.

## Interview practice

**Why use a template?** A browser sends a name. The worker checks that the workspace, method and destination match before attaching credentials. A different workspace cannot reuse the name to send the token elsewhere.

**Why check DNS twice?** A job waits in PostgreSQL. Approval or DNS may change before execution. The worker checks again and connects to the validated IP while TLS checks the hostname.

**Does a submission UUID make POST safe to repeat?** It helps prevent duplicate jobs. A single job deliberately sends repeated requests. Only the receiving API can enforce business-level idempotency.

**What have you actually verified?** Explain separately what the automated tests cover, what you saw in your own target logs and what you measured on Render. Local fixture timings cannot establish remote production capacity.
