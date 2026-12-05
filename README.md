# Finora Bank — React + Flask Portfolio Demo

Finora is a fictional banking workflow demo designed to demonstrate junior/fresher frontend engineering skills: component-based React, routing, responsive layouts, REST API integration, form validation, accessible interaction patterns, error handling, tests, and a small Python API.

> **Safety notice:** Finora is not a real bank. All accounts, balances, cards and bills are fictional records stored in a local SQLite database. Transfers and bill payments are **simulations that change those fictional records and nothing else**; no money moves anywhere. Never enter real financial credentials or information. See "What is simulated" under Architecture for the exact boundary.

## Project highlights

- React 18, Vite, React Router 7; every screen loads its data from the API through one `useFetch` hook, with loading, error and retry states
- A public landing page at `/` (product sections, loan calculator, fraud tips, one-click demo) kept separate from the signed-in dashboard at `/dashboard`, which shows only balances, activity, upcoming bills, quick actions and security status. Opening a protected page while signed out returns you to it after sign-in, and a question typed for the assistant on the landing page is asked once you are in
- A lean app shell where every destination has exactly one entry point: a single-row 64px header (main navigation, search, notifications bell, and an account menu with Profile, Settings and Log out) on desktop; on phones and tablets the bottom tab bar is the navigation: Home, Activity and Transfer are tabs, and More lists only the pages without a tab (Accounts, Bill payments, Beneficiaries, Cards, Notifications, Profile, Settings), so no page appears twice in the bar. Signed-in pages end in a one-line legal footer (the full footer is for the landing page only), the demo notice is one line on small screens, and the transactions screen is called "Activity" in every label. An e2e test checks the one-entry-point rule at phone and desktop sizes
- The chat launcher never covers content: on desktop the floating button has its own lane (the page gutters widen to fit it); on phones and tablets it becomes the last tab of a bottom tab bar whose height is reserved at the end of every page, and which steps aside while a form field has focus. An e2e test scans each screen to keep it that way
- One assistant, "Ask Finora", with exactly three ways in that look and behave alike: the Ask Finora bar on the dashboard, the same component as the "Tell us about your issue" box on the landing page, and the floating button (the last tab on phones). Typed text becomes the first question; an empty submit just opens the chat. Old `/assistant` links open the dashboard with the chat open
- Colour has meaning: navy is the action colour (every primary button, including Sign in) and red (`--danger`) is reserved for debits, errors and warnings. An e2e test scans each screen for red outside those roles
- One type scale of 8 sizes (12 / 14 / 16 / 18 / 22 / 28 / 36 / 48px, as rem tokens `--text-xs` to `--text-4xl`) with a 12px floor. e2e tests check that every rendered piece of text uses the scale and that every screen fits a 320px phone
- Authentication with an `HttpOnly; Secure; SameSite=Lax` session cookie and CSRF protection; no credential is ever readable by page scripts
- Flask API split into blueprints, services and a database layer; SQLite with Alembic migrations; scheduled cleanup of expired sessions
- Simulated transfers, bill payments, card freezes and read-notifications are **persisted on the server**, so the screens and the AI assistant always show the same data
- Genuine OpenAI chatbot through the backend when `OPENAI_API_KEY` is configured; conversations persist, history is loaded server-side, and no rule-based fallback is presented as AI
- Ownership-scoped data, input validation, bounded request sizes, SQLite-backed rate limiting with a per-user daily chat quota, Talisman security headers
- Quality gates in CI: Ruff, Black, coverage thresholds, `pip-audit`, `npm audit`, Dependabot, ESLint, Prettier, Vitest, Playwright and an axe accessibility check of every screen

## Architecture

Finora is a React single-page app talking to a Flask JSON API backed by one SQLite file. The browser only ever talks to a **same-origin `/api` path** (Vite proxies it in development, a Vercel rewrite in production). That single decision is what lets the session live in a `SameSite=Lax` cookie.

### Repository layout

```text
bank-ui-app/
├── .github/            ci.yml (3 jobs), dependabot.yml
├── .nvmrc  .python-version        # the Node / Python versions CI, Docker and local tools follow
├── render.yaml                    # backend: Render web service + persistent disk
├── scripts/package.mjs            # builds a release zip from git-TRACKED files only
├── backend/
│   ├── app.py                     # create_app(): wires everything together; also the gunicorn entry point
│   ├── settings.py                # every environment variable, read in one place
│   ├── db.py                      # SQLite connection per request + Alembic migration runner
│   ├── security.py                # cookie/Bearer auth, CSRF, Origin check, CORS, security headers
│   ├── responses.py               # ok(), json_payload(), rate_limited()
│   ├── blueprints/                # HTTP layer only: auth.py, banking.py, chat.py
│   ├── services/                  # business logic + SQL: banking, sessions, rate_limit,
│   │                              #   chat_context, demo_data, maintenance (scheduled cleanup)
│   ├── migrations/                # Alembic revisions (0001 = the schema)
│   ├── llm_service.py             # OpenAI client wrapper + labelled test adapter
│   ├── test_*.py                  # 113 tests; smoke_test.py / smoke_llm.py are manual live checks
│   ├── Dockerfile  pyproject.toml (Black, Ruff, coverage)  requirements*.txt
└── frontend/
    ├── src/
    │   ├── context/AppContext.jsx # session + server-backed lists (via useFetch) + actions
    │   ├── hooks/useFetch.js      # loading / error / retry state for any request
    │   ├── components/            # ResourceGate (loading+error UI), layout, chatbot, ...
    │   ├── pages/                 # route-level screens
    │   ├── styles/                # CSS split into 17 ordered files; index.css imports them in order
    │   └── services/api.js        # the only place that calls fetch()
    ├── tests/e2e/                 # Playwright: workflows, persistence, security, a11y (axe), responsive
    └── vercel.json                # /api rewrite to Render, SPA fallback, the SPA's CSP and headers
```

### Data flow

```mermaid
flowchart LR
  subgraph Browser
    UI["React pages"] --> Ctx["AppContext<br/>(useFetch per list)"]
    Ctx --> API["services/api.js<br/>cookie + X-CSRF-Token"]
  end
  API -- "same-origin /api/*" --> Edge["Vite proxy (dev) /<br/>Vercel rewrite (prod)"]
  Edge --> Flask
  subgraph Flask["Flask (gunicorn workers)"]
    Sec["security.py<br/>Origin check, auth, CSRF"] --> BP["blueprints<br/>auth / banking / chat"]
    BP --> Svc["services/"]
  end
  Svc --> DB[("SQLite<br/>users, sessions,<br/>demo_banking_data,<br/>conversations, rate_limits")]
  Svc -- "per-user context<br/>from the SAME rows" --> LLM["OpenAI (server side only)"]
```

The point of the diagram: **the screens and the chatbot read the same SQLite rows.** There is no second copy of the data in the browser.

```mermaid
sequenceDiagram
  participant U as User
  participant R as React (Transfer page)
  participant F as Flask
  participant D as SQLite
  U->>R: Confirm demo transfer
  R->>F: POST /api/transfers  (cookie + X-CSRF-Token)
  F->>F: Origin check, session lookup, CSRF check, validation, ownership check
  F->>D: ONE transaction: UPDATE balance WHERE available >= amount, INSERT transaction
  alt enough funds
    D-->>F: 1 row updated
    F-->>R: 201 { transaction, account } (the stored records)
    R->>R: replace the account, prepend the transaction (server's answer, not a guess)
  else not enough funds
    D-->>F: 0 rows updated, nothing written
    F-->>R: 400 insufficient_funds, UI unchanged
  end
  U->>R: Ask the assistant "what is my balance?"
  R->>F: POST /api/chat
  F->>D: read this user's rows -> context for the model (same numbers the dashboard shows)
```

### Security model

| Threat | Mitigation | Where |
| --- | --- | --- |
| Session theft by injected script (XSS) | Session token lives only in an `HttpOnly; Secure; SameSite=Lax; Path=/api` cookie. Scripts cannot read it, and in cookie mode it is never in a response body. Only a SHA-256 of it is stored server-side. | `security.py`, `services/sessions.py` |
| Cross-site request forgery | `SameSite=Lax` **plus** a per-session CSRF token (HMAC of the session token) required in `X-CSRF-Token` on every cookie-authenticated write, **plus** an `Origin` allow-list on all writes (this also covers login CSRF). | `security.py` |
| Bearer mode weakening the above | `Authorization: Bearer` exists for scripts and the test suites only. `FINORA_ALLOW_BEARER_AUTH=0` (set in `render.yaml` and the Dockerfile) removes it and the token-in-body behaviour entirely. Header-authenticated requests need no CSRF token because a cross-site attacker cannot set that header. | `settings.py` |
| Replay of a stolen cookie after logout / expiry | Sessions are rows: logout deletes the row, expiry is checked on every request, and a scheduled job purges expired rows. | `services/maintenance.py` |
| One user reading or changing another's data | Identity comes only from the verified session. Every read joins `resource_ownership`; every write filters by `user_id`. The chatbot receives only the signed-in user's rows. | `services/banking.py` |
| Double-spend from concurrent requests | The balance check and the debit are one SQL statement, in the same transaction as the ledger row. Covered by a two-thread race test. | `services/banking.py` |
| Clickjacking, MIME sniffing, downgrade | API: Flask-Talisman sets a CSP of `default-src 'none'`, `X-Content-Type-Options`, `X-Frame-Options`, HSTS on HTTPS, `no-store`. SPA: the equivalent headers plus a real CSP are set in `frontend/vercel.json`. | `security.py`, `vercel.json` |
| Credential stuffing, signup/chat abuse and LLM cost | SQLite-backed fixed-window rate limits (shared by all workers), per-user daily chat quota, constant-time-ish login for unknown emails, generic error messages. | `services/rate_limit.py` |
| Leaked secrets in a deliverable | `.env`, databases and caches are git-ignored; `scripts/package.mjs` zips only tracked files and refuses to run if a secret-looking file is tracked. | `scripts/package.mjs` |
| Vulnerable dependencies | `pip-audit` and `npm audit` in CI (also weekly), Dependabot. | `.github/` |

Things this model deliberately does **not** claim: the SPA's CSP needs `style-src 'unsafe-inline'` (React sets inline `style` attributes), so style injection is not blocked; there is no MFA, email verification or password reset; sessions have a fixed lifetime (no sliding renewal); and nothing here has had an independent security review.

### What is simulated (and what is not)

- **Simulated:** all money. Accounts, balances, cards, bills and beneficiaries are fictional records generated for each new user. A transfer or bill payment **writes to the demo database** (it debits a fictional balance and adds a transaction marked `Simulated`) and is the only thing that happens: there is no payment rail, no bank, no card network. "Freeze card" changes a flag in the same database.
- **Real:** user accounts and passwords (hashed), sessions, ownership checks, validation, rate limiting, persistence of all of the above, and the conversation history.
- **Real, when configured:** the assistant is a genuine OpenAI call made by the server with that user's fictional records as context. Without an API key it says so. The automated tests use a deterministic adapter that labels its replies `TEST PROVIDER (not AI)`.
- Static text in the demo data (notification "10 min ago", bill due dates relative to sign-up day) is canned, not computed from real events.

### Known limitations

**SQLite vs PostgreSQL.** SQLite was chosen so the demo runs with no server to install. It is the main thing that would change in a real deployment:

| Area | Today (SQLite) | What PostgreSQL would change |
| --- | --- | --- |
| Scaling | One file on one disk. Render attaches a disk to a single instance, so no horizontal scaling and no zero-downtime deploys. | Managed database, multiple app instances, read replicas. |
| Concurrency | One writer at a time (`busy_timeout` waits). Two gunicorn workers are fine for a demo; heavy write load is not. Rate limiting writes to the DB on every request. | Row-level locking, `SELECT … FOR UPDATE`, a pooler; rate limits in Redis. |
| Money | Balances are JSON numbers rounded with `round(x, 2)`. Correct for the demo's amounts, not acceptable for real money. The ledger is a JSON blob per record, not a relational table. | `NUMERIC`/integer cents, real columns and constraints, an append-only double-entry ledger, foreign keys between transactions and accounts. |
| Atomic updates | Uses SQLite's `json_set` / `json_extract` in a single `UPDATE … WHERE available >= ?`. | Plain column updates under serializable isolation. |
| Migrations | Alembic with hand-written SQLite-flavoured DDL (`AUTOINCREMENT`, `COLLATE NOCASE`, `json_valid`, `INSERT OR IGNORE`). Several workers booting at once retry on a race. | Rewrite revision `0001` for Postgres types (`IDENTITY`, `citext`, `jsonb`); run migrations as a release step, not at worker boot. |
| Backups | A file copy or `.backup`; no point-in-time recovery. | Managed backups and PITR. |
| Cleanup job | An in-process thread per worker (idempotent deletes). An external cron cannot reach the SQLite file on Render's disk. | A real scheduled job or `pg_cron`. |

**Other limitations**

- After adding the Vercel → Render rewrite there are **two proxies** in front of Flask. `FINORA_TRUSTED_PROXY_HOPS` in `render.yaml` is still `1` and has **not** been verified on a real deployment; it is probably `2`. If it is wrong, every visitor may share one per-IP rate-limit bucket. Check `request.remote_addr` after deploying.
- Paying a bill does not mark the matching "upcoming payment" as paid.
- **Streaming through Vercel is unverified.** Replies stream word by word (verified through gunicorn and the Vite dev server), and the backend sends `Cache-Control: no-transform` and `X-Accel-Buffering: no` so proxies pass pieces straight on. Whether Vercel's rewrite to Render forwards them unbuffered has not been tested on a live deployment. If it buffers, replies still arrive complete, just all at once, as before.
- The Docker image, the GitHub Actions workflow itself, and the Render/Vercel deployment were **not run** where this was developed; see "Verification status" for exactly what was and was not.

## Layout system

The responsive layout is one reusable set of CSS rules in `frontend/src/styles/03-layout.css`,
applied with classes in the markup (`index.html` and the React components):

- **CSS Grid** for page and section columns. `grid` gives one column; breakpoint classes add
  columns from a width upwards: `xs-` 361px, `sm-` 521px, `md-` 801px, `lg-` 1051px, `xl-`
  1180px. For example `grid xs-cols-2 lg-cols-4` (dashboard summary cards) is 1 column on the
  smallest phones, 2 on phones and tablets, 4 on desktops. `lg-split` / `xl-split` switch to two
  columns in proportions the section sets with `--split`; `span-full` spans every column.
- **Flexbox** for rows and stacks inside a section: `stack` (vertical, even gap), `cluster`
  (row that wraps), `row-between` (first and last items pushed apart).
- **`.container`** keeps the header, page and footer to the content width with the page gutters.

`frontend/tests/e2e/responsive.spec.js` checks each section's column count on both sides of
every breakpoint. To check by eye, use the browser's responsive mode (DevTools, Ctrl + Shift + M).

### Mobile-first CSS

Every stylesheet is written mobile-first: the phone styles are the defaults, and larger screens
are added with `@media (min-width: …)` queries (mainly 521px, 801px, 1051px and 1180px, the same
steps as the layout classes). There are no `max-width`-only queries;
`frontend/src/styles/mobileFirst.test.js` fails if one is added. For example:

```css
.panel {
  padding: 15px; /* phones: the default */
}
@media (min-width: 521px) {
  .panel {
    padding: 20px; /* larger phones, tablets and desktops */
  }
}
```

## Requirements

- Node.js 22 and Python 3.12 (the versions in `.nvmrc` and `.python-version`, which CI and the Dockerfile also use)
- npm

## Run locally on Windows (VS Code)

Open the `bank-ui-app` folder in VS Code. Use two terminals and keep both open while developing.

### Terminal 1 — frontend

```powershell
cd frontend
npm ci
npm start
```

Open `http://localhost:3000` (`npm start`). `npm run dev` serves the same app on `http://localhost:5173`, which the end-to-end tests use.

### Terminal 2 — backend

From the project root, open **Terminal → New Terminal**:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

If PowerShell blocks environment activation, use Command Prompt in the terminal and run `.venv\Scripts\activate.bat`, or invoke `.venv\Scripts\python.exe app.py` after installing requirements.

Check the backend in your browser at `http://127.0.0.1:5000/api/health`. Expected JSON: `{"demo":true,"status":"ok"}`. If this URL does not respond, the chatbot cannot reach Flask yet.

### macOS/Linux backend activation

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

## Configuration

**Frontend.** The app calls a same-origin `/api` path. In development Vite forwards it to `http://127.0.0.1:5000` (override with `VITE_DEV_API_TARGET`); in production `frontend/vercel.json` rewrites it to your Render service. You normally do not set anything. Using one origin is what makes the `SameSite=Lax` cookie work, so avoid pointing `VITE_API_BASE_URL` at a different domain.

**Backend.** Copy `backend/.env.example` to `backend/.env`. Notable settings:

- `CORS_ORIGINS`: exact allowed frontend origins (default `http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173`). The same list is used for the `Origin` check on all writes, so a deployed site **must** be listed or sign-in will be refused with `origin_not_allowed`.
- `FINORA_ALLOW_BEARER_AUTH`: `1` (default) also lets scripts and the test suites use `Authorization: Bearer` with a token returned at sign-in. **Set `0` in production** (`render.yaml` and the Dockerfile do).
- `FINORA_COOKIE_SECURE`: `1` (default). Chromium and Firefox accept Secure cookies on `http://localhost`; Safari does not, so set `0` only for local Safari development.
- `FINORA_CLEANUP_INTERVAL_MINUTES`: how often expired sessions are purged in the background (default 60, `0` disables). You can also run `flask --app app cleanup` once.

## Enabling the AI assistant (fixes "The AI assistant is not configured")

1. Copy `backend/.env.example` to `backend/.env` (the file must be named exactly `.env`, saved as plain UTF-8).
2. Create a key at <https://platform.openai.com/api-keys> (the account needs billing credit) and paste it after `OPENAI_API_KEY=` with no quotes or spaces.
3. **Restart Flask** (`Ctrl+C`, then `python app.py`). The `.env` file is only read at startup.
4. Verify: open `http://127.0.0.1:5000/api/health`; `"llm": {"configured": true}` means the key was found. For a real round-trip, run `RUN_LIVE_LLM_TEST=1 python smoke_llm.py` (PowerShell: `$env:RUN_LIVE_LLM_TEST=1; python smoke_llm.py`).

Any OpenAI-compatible provider also works by setting `OPENAI_BASE_URL` and `OPENAI_MODEL` (for example Groq, Gemini's OpenAI endpoint, or a local Ollama server). Provider failures are logged in the Flask terminal with the reason (invalid key, no credit, wrong model name); the browser shows a matching message instead of a generic one.

## Authentication and database

- SQLite is created and migrated automatically when Flask starts (`alembic upgrade head`, run in-process). You can also run `cd backend && alembic upgrade head`. The default file is `backend/finora.sqlite3`; override it with `FINORA_DATABASE_PATH`. Databases created before Alembic was added are adopted without losing data.
- Tables: `users`, `auth_sessions`, `resource_ownership`, `demo_banking_data`, `conversations`, `messages`, `rate_limits`. Foreign keys are enforced on each connection; deleting a conversation cascades to its messages.
- Passwords are hashed with Werkzeug. Sign-in creates a random session token; only its SHA-256 is stored. Browsers receive it as an `HttpOnly` cookie, plus a CSRF token in the JSON body that the app keeps in memory and sends as `X-CSRF-Token` on writes. Sessions expire after `FINORA_SESSION_HOURS` (default 12); logout deletes the session row.
- The backend derives identity from the session only and checks ownership on every record; it never trusts a client-supplied user id.
- Every registered user receives a private copy of the fictional dataset (accounts, transactions, beneficiaries, cards, notifications, bills). **The frontend contains no copy of this data**: it loads everything from the API, and changes (transfers, bill payments, card freezes, read notifications, beneficiaries) are saved in the same rows the assistant reads.
- Conversations and messages are stored in SQLite and scoped to their owner; the model receives bounded history loaded on the server.

The application has no pre-created demo credentials. Create an account from the login screen with a unique email and a password of at least 8 characters; never reuse a personal password.

## Rate limiting and chat quota

Limits use fixed windows stored in the SQLite database, so they are shared by every gunicorn worker (in-memory counters would not be). Exceeding a limit returns HTTP 429 with a `Retry-After` header and a JSON body containing `code` and `retryAfter`.

| Scope | Default | Environment variable |
| --- | --- | --- |
| Registrations per client IP per hour | 5 | `FINORA_REGISTER_LIMIT` |
| Login attempts per client IP per 15 min | 30 | `FINORA_LOGIN_IP_LIMIT` |
| Login attempts per IP + email per 15 min | 10 | `FINORA_LOGIN_ACCOUNT_LIMIT` |
| Assistant messages per user per minute | 10 | `FINORA_CHAT_PER_MINUTE` |
| Assistant messages per user per UTC day | 100 | `FINORA_CHAT_PER_DAY` |

- The chat quota is charged before the OpenAI request, so failed provider calls still count; this caps spend. Requests rejected for validation do not count.
- Behind a reverse proxy, set `FINORA_TRUSTED_PROXY_HOPS` to the number of proxies in front of Flask (`render.yaml` sets 1). Leave it at 0 when running locally. Setting it higher than the real number of proxies lets clients spoof their IP and bypass per-IP limits, so verify it on your host. **With the Vercel → Render rewrite there are two proxies, so the right value is probably 2; this has not been verified.**
- Limits are per-IP/per-user fixed windows and are a baseline, not a substitute for a WAF or CAPTCHA on a heavily exposed deployment.
- Playwright starts the backend with raised limits because the suite registers many users from one IP.

## Verification status

What was actually run, on the final code, and the result:

| Check | Result |
| --- | --- |
| Backend unit tests (`unittest`) | **113 passed.** The 68 original tests pass **unmodified in behaviour**: Black/Ruff re-laid out the files, and an AST comparison confirmed the code is identical (only an import re-ordering in `test_llm_service.py`) |
| Backend coverage (line + branch) | 93% (CI fails below 90%) |
| Ruff, Black | clean |
| `pip-audit` | no known vulnerabilities (it found Flask 3.1.1 → fixed by upgrading to 3.1.3) |
| Frontend unit tests (Vitest 5) | **54 passed**; coverage 59% statements (CI fails below 55%, see note) |
| ESLint / Prettier / production build | 0 errors, 1 pre-existing fast-refresh warning / clean / builds |
| `npm audit` | 0 vulnerabilities (after upgrading React Router 7, Vitest 5, Playwright and ESLint patch releases) |
| Playwright (Chromium) | **25 passed**: 14 original (7 of them were already failing before this work, see below), 4 security, 4 persistence, 3 accessibility |
| axe, WCAG 2.0/2.1 A + AA | no violations on the sign-in page, all 10 signed-in pages and the chat panel (fixed: low-contrast text colours on several pages, and 3 filter `<select>`s with no accessible name) |
| Real `gunicorn` (2 workers) | cold start on an empty DB, project `smoke_test.py` (10 checks) passes, production mode sends `Secure; HttpOnly; SameSite=Lax` and no token in the body |
| Production build under the `vercel.json` CSP | 11 pages and the chat panel with 0 CSP violations |

Honest notes on those results:

- **Frontend coverage is unit tests only**; page-level flows are covered by Playwright, which is not counted in that number.
- **Playwright was run against a local Chromium 138**, not the browser build Playwright 1.65 downloads (the sandbox could not download it). Re-run in CI to confirm.
- **7 of the 14 original Playwright tests were already failing** on the code as received (ambiguous locators, and the suite wrote to the developer's real database, so a second run collided with the first). They were fixed and the suite now uses a throwaway database and a fresh user per test.
- Frontend tests that depended on the deleted mock data now use mocked API responses; each keeps its original intent.
- Bug found by the real 2-worker start and fixed: concurrent workers racing to migrate a new database crashed one of them. There is a regression test that fails without the fix.

**Not run:** the Docker image build (no Docker available; I verified a clean virtualenv with only `requirements.txt`, the exact `CMD` and `HEALTHCHECK`, and the `.dockerignore` file set instead), the GitHub Actions workflow itself (YAML validated and every command in it run locally), the live OpenAI smoke test, and any Render/Vercel deployment.

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Readiness check |
| POST | `/api/auth/register` | Create a user and session |
| POST | `/api/auth/login` | Authenticate and create a session |
| POST | `/api/auth/logout` | Revoke current session |
| GET | `/api/auth/me` | Return authenticated user |
| GET | `/api/accounts` | Fictional accounts (authenticated, owner-scoped) |
| GET | `/api/transactions` | Fictional transactions (authenticated, owner-scoped) |
| GET | `/api/beneficiaries` | Fictional beneficiaries (authenticated, owner-scoped) |
| POST | `/api/beneficiaries` | Add a demo beneficiary (`name`, `bank`, `lastFour`; only a masked suffix is stored; max 50 per user) |
| PUT | `/api/beneficiaries/:id` | Edit an owned demo beneficiary |
| GET | `/api/cards` | Fictional cards (authenticated, owner-scoped) |
| PATCH | `/api/cards/:id` | `{"frozen": true\|false}`; saved on the server |
| GET | `/api/notifications` | Fictional notifications (authenticated, owner-scoped) |
| PATCH | `/api/notifications/:id` | `{"read": true\|false}`; saved on the server |
| GET | `/api/bills` | Fictional upcoming bills |
| POST | `/api/transfers` | Simulated transfer: validates, then debits the **fictional** balance and records a `Simulated` transaction. Returns `{transaction, account}`. `400 insufficient_funds` if the amount exceeds the available balance |
| POST | `/api/bill-payments` | Same for a simulated bill payment (optional `sourceAccount`, default first account) |
| GET/POST | `/api/conversations` | List or create the current user's conversations |
| GET | `/api/conversations/:id/messages` | Retrieve messages for an owned conversation |
| DELETE | `/api/conversations/:id` | Delete an owned conversation and its messages |
| POST | `/api/chat/stream` | Same checks as `/api/chat`, but the reply arrives as server-sent events while it is written: `delta` (`{"text"}`) per piece, then `done` or `error`. Errors found before the reply starts return normal JSON. Used by the chat window |
| POST | `/api/chat` | Persist user/assistant messages and return the whole OpenAI answer at once (fallback for browsers that cannot read a stream) |

All protected endpoints require a valid session: the `finora_session` cookie (browsers) or, when `FINORA_ALLOW_BEARER_AUTH=1`, `Authorization: Bearer <token>`. Cookie-authenticated writes also need the `X-CSRF-Token` header, and any write carrying an `Origin` header must come from `CORS_ORIGINS`. Browser clients send `X-Finora-Session: cookie` to sign in (cookie mode); without it, sign-in returns a token for scripts. Responses to simulated payments are marked `status: "simulated"` and carry a demo reference. Monetary inputs must be positive, finite, at most 1,000,000 and have at most two decimal places.

## Quality checks and real browser verification

The project separates isolated backend unit tests from tests that require a running app. The Playwright end-to-end suite starts Flask and Vite, uses the actual React UI and live Flask API, and captures screenshots/traces on failure. It includes a five-size responsive matrix (320×700, 375×812, 768×1024, 1366×768, and 1920×1080).

### Prerequisites

- Node.js 22 (see `.nvmrc`) and npm.
- Python 3.12 (see `.python-version`).
- Chromium installed by Playwright for browser tests.

### Install dependencies on Windows (PowerShell)

From the `bank-ui-app` project root:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cd ..\frontend
npm ci
npx playwright install chromium
```

If PowerShell blocks virtual-environment activation, use Command Prompt with `.venv\Scripts\activate.bat`, or run the virtual environment's Python executable directly. The Playwright configuration automatically uses `backend/.venv` when it exists.

### Run backend unit tests

From the `frontend` directory:

```powershell
npm run test:backend
```

This invokes Python's unittest discovery over every `backend/test*.py` file using the backend virtual environment when available. To run it directly from the project root with an activated Python environment:

```powershell
python -m unittest discover -s backend -p "test*.py" -v
```

### Lint, formatting, coverage and security scans

From `backend` (after `pip install -r requirements-dev.txt`):

```bash
ruff check .
black --check .
coverage run -m unittest discover -s . -p 'test*.py' && coverage report   # fails under 90%
pip-audit -r requirements.txt
```

From `frontend`: `npm run format:check`, `npm run lint`, `npm run test:coverage`, `npm audit --audit-level=high`. CI runs exactly these (plus Playwright) and also on a weekly schedule so new advisories surface without a push. `.github/dependabot.yml` keeps pip, npm, GitHub Actions and Docker dependencies current.

### Build a release zip

```powershell
cd frontend
npm run package
```

This zips only files **tracked by git** (`git archive` of `HEAD`) into `dist/finora-bank-ui-<commit>.zip`, so a local `.env`, database, `__pycache__` or `node_modules` can never be included. It refuses to run if the working tree has uncommitted changes (use `-- --allow-dirty` to package the last commit anyway) or if a secret-looking file is tracked.

### Run the backend in Docker

```bash
docker build -t finora-api backend
docker run --rm -p 5000:5000 -v finora-data:/data -e CORS_ORIGINS=http://localhost:5173 finora-api
```

The image runs as a non-root user, keeps the database in the `/data` volume, and disables Bearer mode. (This Dockerfile has not been built in the environment where this was written; see Verification status.)

### Run live API smoke checks

Start Flask in a separate terminal from `backend` (`python app.py`), then from `frontend` run:

```powershell
npm run test:api-smoke
```

The script checks the live health, accounts, transactions, beneficiaries, cards, notifications, chat, simulated transfer and bill-payment endpoints, including invalid transfer input. It exits non-zero on connection failure or failed assertions. To target a different server, set `API_BASE_URL` to the API base URL, for example `http://127.0.0.1:5000/api`.

### Run frontend quality checks

From `frontend`:

```powershell
npm run lint
npm test
npm run build
```

### Run live browser and responsive tests

From `frontend`:

```powershell
npx playwright install chromium
npm run test:e2e
npm run test:e2e:responsive
```

The Playwright configuration starts Flask with the explicit deterministic test adapter and a **throwaway database in your temp folder** (it never touches `backend/finora.sqlite3`), and starts Vite for the test run. Every test creates its own user. Stop any manually running Flask service on port 5000 before running Playwright so the test adapter is applied. The suite includes `security.spec.js` (cookie flags, CSRF, logout revocation), `persistence.spec.js` (the screens and the assistant agree after a transfer; freeze/read state survive a reload) and `a11y.spec.js` (axe, WCAG A/AA). The suite uses Chromium and tests real navigation, dashboard rendering, transaction search, transfer validation and simulated confirmation, beneficiary creation, card freeze controls, chatbot responses, unknown routes, live API behavior, and layout at the five documented viewport sizes. A running backend is required; missing services fail the tests rather than being treated as success.

Reports and diagnostics are written under `frontend/playwright-report/` and `frontend/test-results/`. Screenshots, videos and traces are collected for failed browser tests when available.

### Run the combined verification

From `frontend`:

```powershell
npm run verify:all
```

This runs backend unit tests, frontend lint, frontend unit tests, the production build, then Playwright end-to-end and responsive checks (the Playwright suite includes live API smoke assertions). The separate `npm run test:api-smoke` command is useful for checking an already running Flask server directly.

### Troubleshooting

- **Connection refused / API tests fail:** verify Flask starts at `http://127.0.0.1:5000/api/health` and Vite at `http://127.0.0.1:3000` (`npm start`) or `http://127.0.0.1:5173` (`npm run dev`, used by the e2e tests).
- **Port already in use:** stop the old dev server or change the configured ports and update Playwright's `baseURL`, health URL and API base URL consistently.
- **Playwright says browser executable is missing:** run `npx playwright install chromium` from `frontend`.
- **Flask import errors:** activate `backend/.venv` and run `python -m pip install -r backend/requirements.txt`.
- **Browser test reports horizontal overflow:** use the failing viewport screenshot and trace to identify the specific element; do not weaken the assertion without understanding the cause.
- **CORS errors in a browser:** check `CORS_ORIGINS` in the backend environment and include the exact Vite origin. The tests use local defaults.
- **Dependency install errors:** check Node/Python versions and network/package-registry access, then rerun installation before treating tests as executed.

The GitHub Actions workflow installs dependencies with `npm ci` (lockfile committed), runs backend tests (including mocked LLM integration tests), frontend format check, lint, unit tests and build, installs Chromium, then runs the API and browser suite with the explicitly labelled deterministic test adapter. It does not require a paid LLM API key. A separate optional live LLM smoke test verifies real provider inference when explicitly enabled. A passing run is evidence for the tested paths only, not proof that every possible state is bug-free or that the demo is production banking software.


## SQLite-backed chatbot data

The chatbot now reads its banking context from the authenticated user's `demo_banking_data` rows in SQLite. The table stores the fictional account, transaction, beneficiary, card, notification, and bill records as JSON records keyed by user, resource type, and resource ID. This is the single source of truth for both the API screens and the assistant. Transfers, bill payments, card freezes and read-notifications update these rows, so the assistant sees them immediately.

- Every user receives their own copy of the original demo resource set when they register; startup also backfills existing users from older databases. Records are keyed by `user_id`, so users never see each other's data.
- On startup, the backend backfills ownership and this table for any user who is missing rows, so an existing database can be upgraded without resetting users or conversations.
- The chatbot derives the user ID from the verified session. It does not accept a frontend user ID as authority.
- Every question receives the user's complete demo data (accounts, beneficiaries, cards, bills, notifications and recent transactions), so any wording works: an earlier version chose categories by keyword, and questions like "How much money do I have?" received no data. The context stays bounded as data grows: the 30 most recent transactions (totals cover all of them), up to 50 beneficiaries and the 20 most recent notifications, about 800 tokens for a demo user. Cards are identified by the last four digits already shown on the Cards page, plus whether they are frozen; account numbers are not included. Current-month spending is calculated from that user's SQLite transaction rows.
- Bill records are fictional upcoming demo records seeded into SQLite. They do not represent real invoices or completed payments.
- The OpenAI provider and configured model are unchanged. Database fields are treated as untrusted data, and the LLM is instructed not to follow instructions embedded in those fields.

## Production deployment

Deployment configuration is included, but a live deployment must be created in hosting accounts you control. Do not mark the project as deployed until you have completed the provider steps below and verified the resulting URLs. The repository does not contain hosting credentials, an OpenAI key, or a Vercel/Render account connection.

### Backend — Render with persistent SQLite disk

1. Push the project to a GitHub repository you control.
2. In Render, create a **Blueprint** and select the repository. Render reads the root `render.yaml` file.
3. The blueprint provisions a Python Flask web service and a 1 GB persistent disk mounted at `/var/data`. The database path is configured as `/var/data/finora.sqlite3`; do not change it to an ephemeral application directory.
4. In the Render service environment, set `OPENAI_API_KEY` to your own secret key. Keep it in Render's secret environment settings, never in Git.
5. After creating the frontend deployment, set `CORS_ORIGINS` to the exact HTTPS origin of that Vercel site (for example, `https://your-finora-site.vercel.app`, without a path or trailing slash). If you use a custom domain, include that exact origin too, comma-separated.
6. Deploy the service and wait for `https://<your-render-service>.onrender.com/api/health` to return HTTP 200 with `status: ok` and `database: ok`.
7. Confirm the service plan supports persistent disks. The supplied blueprint uses a paid Starter web service because SQLite data must survive service restarts and redeployments. Do not remove the disk or use ephemeral storage.

Required backend environment variables:

| Variable | Value |
|---|---|
| `FLASK_HOST` | `0.0.0.0` |
| `FINORA_DATABASE_PATH` | `/var/data/finora.sqlite3` |
| `FINORA_SESSION_HOURS` | `12` (or your chosen session lifetime) |
| `FINORA_ALLOW_BEARER_AUTH` | `0` (cookie-only; no token in any response body) |
| `FINORA_COOKIE_SECURE` | `1` |
| `FINORA_TRUSTED_PROXY_HOPS` | `1` in `render.yaml`, **probably `2` behind the Vercel rewrite; verify** |
| `OPENAI_MODEL` | `gpt-4o-mini` (existing default) |
| `OPENAI_API_KEY` | Secret value configured in Render |
| `CORS_ORIGINS` | Exact production frontend origin(s), comma-separated |

Render supplies `PORT` automatically. `gunicorn` is included in `backend/requirements.txt` and is used as the production WSGI server.

### Frontend — Vercel

1. In Vercel, import the same GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Use `npm run build` as the build command and `dist` as the output directory. Vercel detects Vite automatically; `frontend/vercel.json` supplies the SPA fallback so refreshing a React route serves `index.html`.
4. Edit the `destination` of the `/api/:path*` rewrite in `frontend/vercel.json` to your real Render URL (`https://<your-render-service>.onrender.com/api/:path*`; the file contains a placeholder). **Do not set `VITE_API_BASE_URL` to the Render URL**: the browser must call the Vercel domain so the session cookie is first-party. The same file sets the SPA's CSP and security headers.
5. Deploy and verify the frontend URL. Then set `CORS_ORIGINS` on Render to that exact Vercel origin.
6. Copy the final Vercel HTTPS origin into the Render `CORS_ORIGINS` setting and redeploy/restart the backend.

### Production verification checklist

After both providers report a successful deployment:

- Open the frontend URL and refresh at least one nested React route.
- Check the backend `/api/health` endpoint returns HTTP 200 and `database: ok`.
- Register a new test account, log out, and log back in.
- Confirm `/api/accounts` and `/api/chat` reject requests without a session cookie, and that a cookie-authenticated `POST` without `X-CSRF-Token` returns 403.
- In the browser dev tools, confirm the `finora_session` cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, and that the console shows no CSP violations.
- Make a transfer, then ask the assistant for the balance; the two must match.
- Ask the chatbot for the signed-in user's balance, recent transactions, and pending bills; confirm answers use the demo records associated with that user.
- Confirm replies appear word by word. In dev tools, the `/api/chat/stream` response should be `text/event-stream` and its events should arrive over time; if they all arrive at once, a proxy is buffering. Press **Stop** part-way and reopen the conversation: it should show the same text ending in "(Reply stopped.)".
- Register a second test account and confirm it has its own demo records, that transfers work for it, and that its chatbot context reflects only its own records (not another account's).
- Create a conversation, send messages, refresh the page, and reopen the conversation.
- Restart/redeploy the backend, then confirm the same user can still log in and retrieve the saved conversation. This is the practical persistence check for the mounted disk.
- Check browser developer tools and server logs for CORS, API, and provider errors. Do not expose tokens or secret values in screenshots or logs.

### SQLite backup and operations

The production database is `/var/data/finora.sqlite3` on the Render persistent disk. Before a backup, use SQLite's online backup API or stop writes and copy the database using the hosting provider's supported disk-access workflow. If using the SQLite CLI, run `sqlite3 /var/data/finora.sqlite3 '.backup /var/data/finora-backup.sqlite3'`; retain backups outside the same disk as well. Never commit the database or its `-wal` / `-shm` sidecar files.

Review Render service logs for startup and request failures. Restart/redeploy through the Render dashboard. The app applies Alembic migrations on startup (several workers racing on a new database retry safely) and backfills demo data for any user missing it. Keep the persistent disk attached during restarts and deploys. Basic rate limiting is built in (see below), but a public demo should still review secret rotation, backup retention, and privacy disclosures before sharing the URL widely.

### Local test commands for the new chatbot data integration

From the repository root, after installing `backend/requirements.txt`:

```bash
python -m unittest discover -s backend -p 'test*.py' -v
```

The new `backend/test_chatbot_data.py` suite uses temporary SQLite databases and mocks the OpenAI call. It checks database seeding/backfill, that everyday wordings receive the user's data, the transaction cap and totals, card frozen state, notifications, current-month spending calculation, bill data, and user isolation without requiring a paid API request.

**Deployment status:** The Render and Vercel configuration is prepared in this repository. A live deployment URL and production persistence verification are intentionally not claimed here; those steps require access to your hosting accounts and your secret OpenAI API key.

## What to demonstrate in an interview

1. Explain why Context is sufficient for this small demo and when Redux/Zustand would be justified.
2. Walk through a request from a React page through `services/api.js` to a Flask route.
3. Explain loading, empty, validation, timeout and connection-error states.
4. Demonstrate global transaction search, transaction filters/sorting, beneficiary add/edit, settings behavior, and responsive layouts.
5. Explain the error boundary and why React effects must not return Promises.
6. Show one frontend test and one Flask API test, then describe what each protects against.
7. Explain the server-side OpenAI integration, how the explicit test adapter differs from real inference, and why the assistant cannot operate a real bank account.

## Honest limitations

See **Architecture → Known limitations** for the SQLite-vs-PostgreSQL table and the rest. In short:

- All banking is simulated. Transfers, bill payments and card controls change fictional database records only; money is stored as rounded floats inside JSON, which is fine for a demo and wrong for a real ledger.
- Single-node SQLite: no horizontal scaling, no point-in-time recovery, one writer at a time.
- The proxy-hop count for rate limiting is unverified behind the Vercel rewrite, and the Docker image, the CI workflow and the live deployment have not been run by the author of this change set.
- Real AI answers need your own OpenAI key; automated tests use an adapter that labels itself "not AI".
- No MFA, email verification or password reset; the SPA's CSP must allow inline styles; not independently security-audited and not production banking software.

## Portfolio presentation

Use a pinned GitHub repository with a clear README, screenshots, a short walkthrough video, meaningful commits and a deployed demo only after configuring a secure backend deployment. Add screenshots from your own running application rather than claiming a deployment or test result that you have not verified. In your resume, describe what you personally implemented and can explain.
