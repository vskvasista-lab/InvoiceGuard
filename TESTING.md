# Verification results

Local verification was performed on Windows with Node.js 24.18.0, npm 11.16.0 and installed Google Chrome. Exact package versions are in the committed lockfile.

| Check | Verification method | Result |
| --- | --- | --- |
| Graph, tools, HTTP API, SQL and permissions | `npm test`, 14 tests. The deterministic model adapter is confined to tests. Production Express, bcrypt/JWT, LangGraph, tools and Supabase repository code execute. A local test HTTP transport translates the used PostgREST operations for PostgreSQL running in WASM. | Passed |
| Desktop workflow | Playwright in Chrome at 1440 × 960. Register, select an invoice, run the fixture graph, expand receipt and calculation, approve, reopen history and inspect missing delivery. Checks browser exceptions and HTTP errors. | Passed |
| Mobile workflow | Playwright at 390 × 844. Open navigation, download the template, select a scenario and check for horizontal overflow. | Passed |
| Frontend production bundle | `npm run build`, Vite and Tailwind. Desktop and mobile browser captures inspected locally. | Passed |
| Hosted Supabase | Dedicated project migration installed. Account registration, repeatable seeding, owner isolation and production calculation tools were verified against the real API. INV-102 returned 1,000,000 paise; INV-104 returned unknown delivered quantity and amount. This database check used zero model calls. | Passed |
| Live OpenAI end to end | Genuine request through the backend on INV-102. OpenAI returned HTTP 429. A separate minimal request identified `credit_balance_exhausted`. The failed run was persisted with zero executed tools. | Blocked by API credits |

The fixtures verify all four scenarios, arithmetic with overlapping price and quantity issues, receipt-ID deduplication, independent evidence retrieval, conditional revision, revision/call/tool limits, invalid output repair, provider failures, exact tool permissions, owner isolation, authenticated review, concurrent idempotent approval, CSV limits, untrusted descriptions, interruption recovery and RLS grants. The migration and sample seed were applied twice in fixture PostgreSQL.

The live test requires a reviewable quantity result with ₹10,000 requiring review, a persisted human approval, a saved history entry and a separate missing-delivery escalation. Re-run `npm run test:live` after funding the OpenAI API project or configuring a funded replacement key.
