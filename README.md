# InvoiceGuard

InvoiceGuard helps an accounts-payable reviewer decide whether to approve a supplier invoice. A matching invoice number, a short delivery and a missing goods receipt call for different decisions. The workspace keeps the source records, calculations, agent handoffs and human decision together so the reviewer can tell them apart.

## Run locally

Use Node.js 24 and npm. From this repository’s root, run the following in PowerShell. For a fresh checkout, create the two environment files before starting.

```powershell
npm ci
Copy-Item server/.env.example server/.env
Copy-Item frontend/.env.example frontend/.env.local
```

Set the private variables in `server/.env`. Generate a JWT signing secret locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Keep the generated value private. Keep existing configured files when updating the checkout.

| Setting | Purpose |
| --- | --- |
| `SUPABASE_URL` | Dedicated project URL with the public schema enabled in the Data API |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend-only service-role or secret key for that project |
| `OPENAI_API_KEY` | Funded OpenAI API project key |
| `OPENAI_MODEL` | Defaults to `gpt-4.1-mini`. Choose a model that supports Chat Completions, function calling and strict JSON-schema output. |
| `JWT_SECRET` | At least 32 characters of cryptographically random secret material |
| `CLIENT_ORIGIN` | Exact allowed browser origins, comma-separated. Local default is `http://localhost:5173`. |
| `PORT` | Express port, default 4000 |
| `VITE_API_BASE_URL` | The frontend’s only environment setting. Set in `frontend/.env.local`, default `http://localhost:4000/api`. |

In the dedicated Supabase project, open SQL Editor and run the entire [migration](supabase/migrations/20261208042856_invoiceguard.sql). It is transactional and repeatable on the InvoiceGuard schema. It creates eight application tables, RLS, role grants, owner indexes and the seed and review functions. Use an empty dedicated project for first installation.

```powershell
npm run dev
```

Open [the local workspace](http://localhost:5173). The [health endpoint](http://localhost:4000/api/health) reports backend availability and the presence of AI, database and JWT configuration. A configured key can still have exhausted credits.

Register, click **Load sample records**, choose **Quantity mismatch**, enter a goal and click **Run investigation**. Open an evidence reference or trace event to inspect its contents. After verification, record a decision and reopen the case in History. A signed-out visitor can browse the public sample catalog. Each account receives its own records when it loads the samples.

## Agent architecture

React, Vite, React Router and Tailwind render the workspace. Authenticated Fetch requests reach an Express API. The backend uses bcrypt, expiring signed JWTs, Zod, LangGraph JavaScript, the OpenAI SDK and Supabase PostgreSQL.

```mermaid
flowchart TD
    U[Human goal and selected invoice] --> I[Intake agent]
    I -->|Validated plan and handoff| A[Investigation agent]
    A -->|Findings and source IDs| V[Verification agent]
    V -->|One correction allowed| A
    V -->|Supported findings| R[Awaiting human review]
    V -->|Missing evidence or unresolved disagreement| C[Needs clarification]
    R --> D[Approve, reject or request clarification]
    I -.-> T[Owner-scoped tools and persisted trace]
    A -.-> T
    V -.-> T
    T <--> P[(Supabase PostgreSQL)]
```

Intake checks the invoice and supplier and produces a three-step plan. Investigation selects record and calculation tools through model function calls. Verification starts a fresh message history, reads the cited records again and recomputes the variance. The graph sends correctable findings back once. This division gives the reviewer a visible record of what the investigator proposed and what an independent check could substantiate.

Each role has its own instructions, allowed tool set and validated output schema. The owner and invoice scope come from the authenticated request. Tool inputs and outputs pass through Zod. Uploaded descriptions and model handoffs enter the prompt as data. The executable tools can only read permitted records and perform calculations. A code-level check compares finding kinds and exact source IDs against the verifier’s fresh calculation before approval becomes available.

A run allows 20 provider attempts in total, including retries, at most eight tool calls in one response, one output repair per agent visit and one reinvestigation. The execution deadline is three minutes. Transient 429/5xx errors receive at most two retries. An exhausted balance or failed authentication stops the run. The UI polls saved events and snapshots. The trace contains arguments, observations, durations, outcomes and operational handoffs.

## Records and arithmetic

| Synthetic invoice | Evidence | Expected review |
| --- | --- | --- |
| INV-101 | 50 ordered, delivered and billed at ₹120 | Clean, ₹0 requiring review |
| INV-102 | 100 ordered and billed, 80 delivered at ₹500 | 20 × ₹500 = ₹10,000 requiring review |
| INV-103 | Same supplier and bill number as a separate historical invoice | Possible duplicate. Human matching is required before assigning exposure. |
| INV-104 | Invoice and order exist, receipt missing | Request delivery evidence. Delivered quantity and exposure remain unknown. |

The owner-scoped `ig_seed_samples` procedure is safe to run more than once. Each scenario has a separate supplier and order. The historical duplicate references another order. Samples load as business records. AI findings are generated only when the user runs an investigation.

Money is stored and calculated in integer paise. Receipt IDs are deduplicated. Excess quantity is valued at the invoice unit price. Positive price variance applies only to the remaining matched units. The components therefore cover disjoint units. An exact price difference is still reportable when a delivery record is missing. Duplicate identity, missing evidence or ambiguous allocation leaves the total undetermined. Multiple invoices on one order require manual allocation.

Download the [CSV template](frontend/public/examples/template.csv) or the [four example files](frontend/public/examples). The template demonstrates an upload against a known order. Uploading another invoice against an already billed sample order deliberately triggers the allocation check. Load synthetic records before importing the four reserved example IDs. Reimporting identical records is idempotent. Different content for an existing ID is rejected. Files support 1–50 rows, up to 64 KiB, INR, positive whole quantities up to 1,000,000, unit prices up to ₹1,000,000 and one item per invoice. Unknown supplier or order IDs are retained for investigation. Only invoice CSV import is supported.

## Authentication, persistence and operation

All business records use authenticated owner predicates in the server. Account registration and login look up account identity by normalized email, hash passwords with bcrypt and issue eight-hour HS256 JWTs with issuer and audience checks. Tokens are kept in browser session storage. Auth endpoints have a rate limit. CORS accepts configured origins. The public and Supabase authenticated roles have no direct table or function grants. The backend service role has explicit grants, and the browser receives only the user’s scoped API results.

Investigations store plan, evidence snapshots, findings, handoffs, call counts, verification feedback and recommendation. Trace events and human decisions live in separate tables. A partial unique index permits one active run per owner. A request UUID makes a repeated submission idempotent. The decision function locks the owner’s run, checks reviewability, records one immutable decision and returns success on an identical repeat. Approval records a review decision only.

Run **one backend instance**. The graph runs in that process. On the next status, history or create request, the API reconciles unfinished runs from a previous worker as interrupted and expires overdue work. Open History and choose **Prepare a new run** to retry with the same inputs. Completed events survive restarts. Avoid overlapping backend instances during deployment. The invoice picker shows the latest 200 selectable records, and history shows the latest 100 runs. Investigations with more than 64 matches in a single related-record query escalate. Uploading an invoice does not create an order, supplier or receipt.

## Deploy

1. Push this repository, including its lockfile, to GitHub. Keep all local environment files ignored.
2. In Render, create a Blueprint from the repository root. [render.yaml](render.yaml) defines the Node service, its build and start commands, generated JWT secret and `/api/health` check. Enter the Supabase URL, service-role key, OpenAI key and the intended Vercel origin in Render’s environment panel. The free service may sleep between requests. Wait for **Live** and copy the assigned HTTPS origin.
3. In Vercel, import the repository with the repository root as the project directory. [vercel.json](vercel.json) builds `frontend/dist` and rewrites React Router paths. Set `VITE_API_BASE_URL` for Production to the real Render origin plus `/api`. Deploy after changing this value because Vite embeds it during the build.
4. Put the exact assigned Vercel origin in Render’s `CLIENT_ORIGIN` and redeploy Render. Verify the health URL and a direct reload of `/history`. Register on the deployed frontend and complete the quantity and missing-delivery cases.
5. Inspect [the submission checklist](CHECKLIST.md) before recording the demo. The [demo script](DEMO.md) is designed for four minutes.

See the [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite) and [Render Blueprint reference](https://render.com/docs/blueprint-spec) for hosting configuration.

## Verification

```powershell
npm test
npm run build
npm run test:browser
npm run test:database
npm run test:live
```

The first two test suites use local fixtures and can run without OpenAI or Supabase credentials. Browser tests use installed Chrome on Windows or Playwright Chromium elsewhere. Set `CHROME_PATH` for another local Chrome installation or run `npx playwright install chromium`. `test:database` creates a synthetic test owner in configured Supabase and executes the production database/calculation tools. `test:live` creates another isolated owner, makes billable OpenAI calls, and checks approval, history and missing-evidence escalation end to end. Test owners and their synthetic records remain in the dedicated project. See [verification results](TESTING.md) for what actually ran.

## Google account access

Open `/login` or `/signup`. In Google Auth Platform, configure the audience and create an OAuth client of type **Web application**. Add the exact frontend origins under **Authorized JavaScript origins**, including `http://localhost:5173` for local use and the Vercel origin for production. Add test users if the Google app is in testing mode. Set the resulting public client ID as `GOOGLE_CLIENT_ID` in `server/.env` or the Render environment, then restart the backend. This integration uses the Google Identity Services popup and needs only the web client ID.

The first successful Google sign-in creates an InvoiceGuard owner. Later sign-ins reuse that owner by Google's verified subject identifier. Existing password accounts with the same email continue using password sign-in. The API verifies Google signatures, issuer, intended audience, expiration and verified email before issuing the normal InvoiceGuard session.
