# Pollaris — Community Decision-Making & Live Polling Platform

Pollaris is a full-stack community polling and decision-making web application that combines atomic single-choice voting, structured discussions, real-time notifications, content moderation, and Google Gemini AI decision support.

---

## Key Features (13 Use Cases)

| UC | Feature | Description |
|---|---|---|
| **UC01** | Home Discovery Feed | Browse public polls with search, category filter, sorting (`Trending`, `New`, `Top`), pagination, and bookmarks |
| **UC02** | Create Poll | Create polls with 2–10 options, visibility (`PUBLIC`/`UNLISTED`), result policies (`ALWAYS`/`AFTER_VOTE`/`AFTER_CLOSE`), deadline, draft auto-save, and AI Copilot suggestions |
| **UC03** | Explore & AI Opinion Summary | Explore polls by category with live community opinion charts and Gemini-powered opinion summaries (pros/cons matrix) |
| **UC04** | Manage My Polls | View created/bookmarked polls, edit metadata, close polls early, or delete polls (creator/admin RBAC) |
| **UC05** | Notifications Center | In-app notification bell with unread badge polling (30s) and dedicated notifications center with filters, mark-as-read, and delete |
| **UC06** | Cast Vote | Atomic, concurrency-safe single-choice voting (1 vote per user per poll enforced at DB level) with live result charts |
| **UC07** | Authentication & Profile | Register, sign in (rate-limited at 5 failed attempts/min/IP), JWT auth (`HS256`, 24h), profile editing, and password change |
| **UC08** | Change Vote | Atomically switch votes on active polls without inflating total voter counts |
| **UC09** | Threaded Discussions | Nested comments with option tags, verified voter badges, upvotes, profanity filtering, and soft delete |
| **UC10** | Personal Criteria AI Comparison | Compare poll options against custom weighted criteria (total = 100%) using Gemini AI without storing personal weights |
| **UC11** | Final Decision Record | Creators record and explain the final decision after poll closure, displayed separately from verified vote tallies |
| **UC12** | Content Reporting | Report polls or comments for spam, harassment, misinformation, or off-topic content (duplicate reports blocked) |
| **UC13** | Admin Moderation Queue | Role-based admin queue (`ADMIN` only) to dismiss reports, hide content, or remove violating polls/comments |

---

## Architecture & Tech Stack

- **Frontend (`src/client`)**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Axios, Lucide Icons, Recharts
- **Backend (`src/server`)**: Node.js, Express 4, TypeScript, Zod validation, Helmet, CORS, `express-rate-limit`
- **Database & ORM**: PostgreSQL 16, Prisma 5 (enforcing vote uniqueness, non-negative tallies, and referential integrity at DB level)
- **Authentication**: `bcryptjs` password hashing (10 salt rounds) + `jsonwebtoken` (`HS256`, 24h expiry)
- **AI Integration**: `@google/generative-ai` (Google Gemini API, optional locally — degrades gracefully to `UNAVAILABLE`)
- **Testing**:
  - Backend Unit & Integration: Jest + Supertest + `ts-jest` (isolated mocked unit suite + PostgreSQL integration/concurrency suite) + Backend Testing Agent
  - Frontend Unit: Vitest + React Testing Library + `@vitest/coverage-v8` + Frontend Testing Agent
  - System / UI E2E & Coverage: Playwright (74 scenarios across UC01–UC13), Functional Coverage Mapper, and `c8` (`NODE_V8_COVERAGE`) instrumented backend coverage

---

## Prerequisites & What to Install (Windows)

Before running Pollaris on **Windows 10 / 11**, install the following tools:

| Software | Recommended Version | Purpose | Download / Verify Command |
|---|---|---|---|
| **Node.js (with npm)** | `>= 20.x` (LTS `22` or `24` recommended) | Runs Backend API, Frontend Next.js app, and test suites | https://nodejs.org/ → verify: `node -v; npm -v` |
| **Git for Windows** | Latest | Clone repository & manage branches | https://git-scm.com/download/win → verify: `git --version` |
| **Docker Desktop for Windows** | Latest (WSL 2 backend enabled) | Runs PostgreSQL 16 dev (`5432`) & test (`5433`) databases automatically | https://www.docker.com/products/docker-desktop/ → verify: `docker --version; docker compose version` |
| **Modern Web Browser** | Chrome, Edge, or Firefox (latest) | Open and interact with Pollaris UI | Any modern browser |
| **Google Gemini API Key** *(Optional)* | Free tier from Google AI Studio | Enables live AI Copilot, AI Summary & Criteria Comparison | https://aistudio.google.com/apikey *(leave empty locally — AI degrades gracefully to `UNAVAILABLE`)* |

> **Alternative without Docker:** If you prefer a native Windows PostgreSQL 16 installation instead of Docker, create two databases named `pollaris` and `pollaris_test` with matching credentials in `src/server/.env` and `src/server/.env.test`.

---

## Pre-Flight Checklist on Windows (What to Prepare Before Starting)

Complete these quick checks to avoid the most common Windows setup issues:

1. **Start Docker Desktop first** and wait until the Docker whale icon in the taskbar shows **Engine running** (green).
2. **Avoid PostgreSQL Port `5432` Conflict (`P1000` error):**
   - If you previously installed native PostgreSQL on Windows, it binds to port `5432` and causes `Error: P1000: Authentication failed against database server at localhost` when Prisma tries to reach Docker's PostgreSQL.
   - Fix: press `Win + R` → type `services.msc` → find `postgresql-x64-*` → right-click → **Stop** (and optionally set Startup type to *Manual*).
3. **Ensure Required Ports Are Free:**
   - `3000` — Frontend web app (Next.js)
   - `4000` — Backend REST API (Express)
   - `5432` — PostgreSQL dev database (`pollaris`)
   - `5433` — PostgreSQL throwaway test database (`pollaris_test`)
4. **Windows PowerShell 5.1 Syntax Note:**
   - In Windows PowerShell 5.1, separate commands on the same line with `;` (not `&&`), or run one line at a time.
   - If PowerShell blocks `npm` or `npx` scripts with an execution policy error, run once in PowerShell:
     ```powershell
     Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
     ```

---

## Step-by-Step Guide to Run & Open Pollaris on Windows

### 1. Clone the Repository & Open PowerShell in the Project Root

```powershell
git clone https://github.com/Tuan-01/Pollaris.git
cd Pollaris
```

### 2. Start PostgreSQL Databases via Docker Compose

From the repository root (`Pollaris/`):

```powershell
docker compose up -d
docker ps
```

Confirm both containers are **Up**:
- `pollaris-db-1` (dev database `pollaris`) on `localhost:5432`
- `pollaris-db-test-1` (throwaway `tmpfs` test database `pollaris_test`) on `localhost:5433`

### 3. Configure Environment Variables

Never commit real `.env`, `.env.test`, or `.env.local` files. Copy the example templates once:

**Windows PowerShell:**
```powershell
Copy-Item src/server/.env.example src/server/.env
Copy-Item src/server/.env.test.example src/server/.env.test
Copy-Item src/client/.env.example src/client/.env.local
```

**macOS / Linux / Git Bash:**
```bash
cp src/server/.env.example src/server/.env
cp src/server/.env.test.example src/server/.env.test
cp src/client/.env.example src/client/.env.local
```

Key environment variables:
- `src/server/.env`:
  - `DATABASE_URL` — `postgresql://pollaris:pollaris@localhost:5432/pollaris?schema=public`
  - `JWT_SECRET` — random string, minimum 32 characters
  - `PORT` — default `4000`
  - `CORS_ORIGIN` — default `http://localhost:3000`
  - `GEMINI_API_KEY` — optional (leave `""` locally; AI endpoints degrade gracefully)
  - `GEMINI_MODEL` — default `gemini-1.5-flash`
- `src/server/.env.test`:
  - `DATABASE_URL` — must point to a database whose name contains `test` (default `postgresql://pollaris:pollaris@localhost:5433/pollaris_test?schema=public`)
- `src/client/.env.local`:
  - `NEXT_PUBLIC_API_URL` — default `http://localhost:4000`

### 4. Install Dependencies (Backend & Frontend)

```powershell
# Backend
cd src/server
npm ci

# Frontend
cd ../client
npm ci

# Return to repo root
cd ../..
```

### 5. Run Database Migrations & Seed Demo Data

From `src/server`:

```powershell
cd src/server
npx prisma migrate deploy
npx prisma generate
npx prisma db seed
```

Expected seed output: `4` ready-to-login demo accounts (`alice`, `bob`, `carol`, `admin`) and `9` sample polls (`a1`–`a9`).

### 6. Start Backend & Frontend (2 Separate PowerShell Windows)

Keep **both** terminals running while using the application:

**PowerShell Window 1 — Backend API (`http://localhost:4000`):**
```powershell
cd src/server
npm run dev
```
Wait until you see: `Pollaris API listening on http://localhost:4000`.

**PowerShell Window 2 — Frontend Web App (`http://localhost:3000`):**
```powershell
cd src/client
npm run dev
```
Wait until you see: `Ready in ...` on `http://localhost:3000`.

### 7. Open Pollaris in Your Browser

| What to Open | Exact URL | Expected Result |
|---|---|---|
| **Pollaris Web Application (Main UI)** | `http://localhost:3000` | Home Discovery Feed with live stats & 8 public polls |
| **Backend Health Check** | `http://localhost:4000/api/health` | `{"status":"ok"}` |
| **Admin Moderation Dashboard** | `http://localhost:3000/admin/moderation` | Sign in with `admin@pollaris.app` / `Admin123!` |

> **Important:** Open **`http://localhost:3000`** to use the web app. Visiting `http://localhost:4000` directly returns `{"error":{"code":"ROUTE_NOT_FOUND","message":"Route not found"}}` because port `4000` only serves `/api/*` endpoints.

### 8. Stopping the App Cleanly on Windows

- Press `Ctrl + C` in both PowerShell windows (Backend & Frontend).
- Stop PostgreSQL containers (keeps saved dev data):
  ```powershell
  docker compose stop
  ```
- *(Optional)* Completely reset the local dev database volume and re-seed fresh data:
  ```powershell
  docker compose down -v
  docker compose up -d
  cd src/server
  npx prisma migrate deploy
  npx prisma db seed
  ```

### Common Windows Troubleshooting

| Issue | Cause | Fix |
|---|---|---|
| `P1000: Authentication failed against database server at localhost` | Native Windows PostgreSQL service is occupying port `5432` or Docker volume has old credentials | Stop `postgresql-x64-*` in `services.msc`, then run `docker compose down -v; docker compose up -d` |
| `localhost:4000` shows `ROUTE_NOT_FOUND` | Opened Backend API root instead of Frontend | Open **`http://localhost:3000`** for the UI, or `http://localhost:4000/api/health` to test the API |
| `EADDRINUSE: address already in use :::3000` or `:::4000` | Another terminal is already running the server | Close the old terminal or terminate the process using the port |
| `&&` token error in PowerShell | Windows PowerShell 5.1 does not support `&&` | Replace `&&` with `;` or run each command on its own line |
| `docker: error during connect` / `npipe:////./pipe/docker_engine` | Docker Desktop is not running | Launch **Docker Desktop** from the Start menu and wait for Engine Running |

### 9. Automated Testing, Testing Agents & Code Coverage (PA5)

All automated test suites, testing agents, and coverage reports are runnable with single commands. Unit test coverage and system test coverage are measured and reported separately, with a **≥ 80% statement coverage** gate (and **≥ 80% functional coverage** across all 13 Use Cases).

| Test Layer | Single Command (PowerShell / Bash) | DB / Server Required? | Report Output Path |
|---|---|---|---|
| **Backend Unit Tests & Coverage** | `cd src/server; npm run test:unit:coverage` | No (fully mocked Prisma & Gemini) | `src/server/coverage/unit-server/` |
| **Backend Unit Testing Agent** | `cd src/server; npm run test:agent` | No (supports `-- --generate-missing`) | `src/server/coverage/unit-server/agent-summary.json` |
| **Backend Integration & Concurrency** | `cd src/server; npm run test:integration` | Yes (`db-test` on `:5433`) | Terminal output |
| **Frontend Unit Tests & Coverage** | `cd src/client; npm run test:coverage` | No (`jsdom` + mocked API/Router) | `src/client/coverage/unit-client/` |
| **Frontend Unit Testing Agent** | `cd src/client; npm run test:agent` | No (supports `-- --generate-missing`) | `src/client/coverage/unit-client/agent-summary.json` |
| **System / UI Tests (Playwright)** | `cd src/e2e; npm run test:e2e` | Yes (`db-test` + Server + Client) | `src/e2e/playwright-report/`, `src/e2e/reports/e2e-results.json` |
| **System Functional Coverage** | `cd src/e2e; npm run test:e2e:functional-coverage` | After `test:e2e` | `src/e2e/reports/functional-coverage.json` |
| **Instrumented System Test Coverage** | `cd src/e2e; npm run test:system:coverage` | Yes (`db-test` on `:5433`; auto-starts instrumented backend & frontend) | `coverage/system-server/` |

**First-time Playwright setup (once per machine):**
```powershell
cd src/e2e
npm install
npx playwright install chromium
```

**Typecheck & Production Builds:**
```powershell
# Backend
cd src/server; npm run typecheck; npm run build

# Frontend
cd src/client; npm run typecheck; npm run build
```

---

## Demo Accounts & Seed Data

The idempotent seed script ([`src/server/prisma/seed.ts`](src/server/prisma/seed.ts)) seeds **4 ready-to-login demo accounts** (with real `bcryptjs` hashes restored on every run) and **9 sample polls** (`a1`–`a9`) covering all 8 categories, voting policies, comments, and moderation/decision states:

| Username | Email | Password | Role | User ID |
|---|---|---|---|---|
| `alice` | `alice@example.com` | `Password123!` | `USER` | `00000000-0000-4000-8000-000000000001` |
| `bob` | `bob@example.com` | `Password123!` | `USER` | `00000000-0000-4000-8000-000000000002` |
| `carol` | `carol@example.com` | `Password123!` | `USER` | `00000000-0000-4000-8000-000000000003` |
| `admin` | `admin@pollaris.app` | `Admin123!` | `ADMIN` | `00000000-0000-4000-8000-000000000004` |

**9 Seeded Sample Polls (`00000000-0000-4000-8000-0000000000a1` … `a9`):**
- `a1` (`TECHNOLOGY`, `ALWAYS`, Open, by `alice`): *"Which language should I learn first for a backend job?"*
- `a2` (`TECHNOLOGY`, `ALWAYS`, Open, by `alice`): *"Which laptop should I buy for university?"* (9 threaded comments with nested replies)
- `a3` (`TRAVEL`, `AFTER_VOTE`, Open, by `bob`): *"Where should our group travel this summer?"*
- `a4` (`FOOD`, `ALWAYS`, Closed + Final Decision recorded, by `carol`): *"Which restaurant should we choose for the team dinner?"* (decision differs from vote leader)
- `a5` (`ENTERTAINMENT`, `ALWAYS`, Closed early, awaiting decision, by `bob`): *"Which movie should we watch this weekend?"*
- `a6` (`SPORTS`, `AFTER_CLOSE`, Open, by `carol`): *"Which sport should beginners start with?"*
- `a7` (`LIFESTYLE`, `ALWAYS`, Expired past deadline, by `alice`): *"Should I live alone or share an apartment?"*
- `a8` (`COMMUNITY`, `ALWAYS`, Open, by `bob`): *"Which community activity should we organize next month?"*
- `a9` (`GENERAL`, `UNLISTED`, Open, by `carol`): *"How should our class celebrate graduation?"* (hidden from public feed; link-only)

---

## Project Structure

```text
Pollaris/
├── docker-compose.yml              # PostgreSQL 16 containers (db:5432, db-test:5433)
├── README.md
├── docs/                           # Architecture, Use Case Specs, UI Prototypes, Test Plan
├── pa/                             # Course project artifacts (PA1–PA5)
└── src/
    ├── server/                     # Express + TypeScript + Prisma Backend API
    │   ├── prisma/
    │   │   ├── schema.prisma       # Full MVP database schema (10 models)
    │   │   ├── migrations/         # SQL migrations
    │   │   └── seed.ts             # Idempotent development seed script
    │   ├── scripts/
    │   │   └── make-token.ts       # CLI helper to mint HS256 dev JWTs
    │   ├── src/
    │   │   ├── app.ts              # Express app & router mounting
    │   │   ├── index.ts            # HTTP server entrypoint
    │   │   ├── config/             # Environment validation (Zod)
    │   │   ├── controllers/        # HTTP route controllers
    │   │   ├── lib/                # Shared clients (Prisma, Gemini)
    │   │   ├── middlewares/        # Auth (requireAuth/requireAdmin), validate, errorHandler
    │   │   ├── routes/             # API routers (auth, poll, notification, comment, ai, moderation)
    │   │   ├── services/           # Business logic services
    │   │   ├── types/              # Zod request schemas & shared DTO types
    │   │   └── utils/              # AppError/Errors, asyncHandler
    │   └── tests/                  # Jest + Supertest unit/integration/concurrency suites
    └── client/                     # Next.js 14 App Router Frontend
        └── src/
            ├── app/                # Pages (/, /create, /polls/[id], /login, /profile, /notifications, ...)
            ├── components/         # Navbar, AuthModal, ResultChart, ai/, moderation/, notifications/
            ├── context/            # AuthContext (JWT session hydration & auth actions)
            ├── lib/api/            # Axios client & domain API modules (client, auth, polls, notifications)
            └── types/              # TypeScript domain contracts (auth, poll, notification)
```

---

## Team Members (Group 05)

| Name | Student ID | Role |
|---|---|---|
| **Nguyễn Thành Tuân** | 24127579 | Team Leader / Full-Stack & Architecture |
| **Trần Hữu Phước** | 24127511 | Backend Developer & Database Designer |
| **Mạc Văn Hải An** | 24127316 | Frontend Developer & UI/UX Designer |
| **Dư Bá Khoa** | 24127059 | QA Engineer, AI Integration & Frontend Developer |
