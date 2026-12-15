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
- **Testing**: Jest + Supertest + `ts-jest` (unit, integration, and concurrency test suites against an isolated test DB)

---

## Prerequisites

- **Node.js** `>= 20` (with `npm`)
- **Docker** & **Docker Compose** (or a local **PostgreSQL 16** server)

---

## Local Setup & Running the App

### 1. Start PostgreSQL databases via Docker Compose

From the repository root:

```powershell
# PowerShell / Bash
docker compose up -d
```

This starts two PostgreSQL 16 containers:
- `db` (dev database `pollaris`) on `localhost:5432`
- `db-test` (throwaway `tmpfs` test database `pollaris_test`) on `localhost:5433`

> **Windows note:** Make sure no local Windows PostgreSQL service is already bound to port `5432`; otherwise stop it (`services.msc` → `postgresql-x64-*`) before starting Docker.

### 2. Configure Environment Variables

Never commit real `.env`, `.env.test`, or `.env.local` files.

**PowerShell:**
```powershell
Copy-Item src/server/.env.example src/server/.env
Copy-Item src/server/.env.test.example src/server/.env.test
Copy-Item src/client/.env.example src/client/.env.local
```

**Bash:**
```bash
cp src/server/.env.example src/server/.env
cp src/server/.env.test.example src/server/.env.test
cp src/client/.env.example src/client/.env.local
```

Key environment variables:
- `src/server/.env`:
  - `DATABASE_URL` — PostgreSQL connection string (default points to `localhost:5432/pollaris`)
  - `JWT_SECRET` — random string, minimum 32 characters
  - `PORT` — default `4000`
  - `CORS_ORIGIN` — default `http://localhost:3000`
  - `GEMINI_API_KEY` — optional (leave `""` locally; AI endpoints degrade gracefully)
  - `GEMINI_MODEL` — default `gemini-1.5-flash`
- `src/server/.env.test`:
  - `DATABASE_URL` — must point to a database whose name contains `test` (default `localhost:5433/pollaris_test`)
- `src/client/.env.local`:
  - `NEXT_PUBLIC_API_URL` — default `http://localhost:4000`

### 3. Install Dependencies

```powershell
# Backend
cd src/server
npm ci

# Frontend (in another terminal or from repo root)
cd ../client
npm ci
```

### 4. Run Database Migrations & Seed

From `src/server`:

```powershell
npx prisma migrate deploy
npx prisma generate
npx prisma db seed
```

### 5. Start Backend & Frontend

**Terminal 1 — Backend API (`http://localhost:4000`):**
```powershell
cd src/server
npm run dev
```
Verify health check at `http://localhost:4000/api/health` (`{"status":"ok"}`).

**Terminal 2 — Frontend App (`http://localhost:3000`):**
```powershell
cd src/client
npm run dev
```
Open `http://localhost:3000` in your browser.

### 6. Run Typecheck, Tests & Production Builds

**Backend (`src/server`):**
Make sure `db-test` (port `5433`) is running and migrated (or Prisma migrations applied to the test DB), then run:

```powershell
cd src/server
npm run typecheck
npm test
npm run build
```

**Frontend (`src/client`):**
```powershell
cd src/client
npm run typecheck
npm run build
```

---

## Demo Accounts & Seed Data

The seed script ([`src/server/prisma/seed.ts`](src/server/prisma/seed.ts)) currently seeds the following records (idempotent upsert by fixed UUIDs):

| Username | Email | Role | User ID | Password Status |
|---|---|---|---|---|
| `alice` | `alice@example.com` | `USER` | `00000000-0000-4000-8000-000000000001` | Placeholder (`seed-not-a-real-hash`) |
| `bob` | `bob@example.com` | `USER` | `00000000-0000-4000-8000-000000000002` | Placeholder (`seed-not-a-real-hash`) |
| `carol` | `carol@example.com` | `USER` | `00000000-0000-4000-8000-000000000003` | Placeholder (`seed-not-a-real-hash`) |

- **Seeded sample poll:** `00000000-0000-4000-8000-0000000000a1` — *"Which language should I learn first for a backend job?"* (created by `alice`, category `TECHNOLOGY`, options: `TypeScript`, `Python`, `Java`).
- **Testing authentication locally:** Because the current `seed.ts` stores a placeholder `passwordHash` rather than a `bcryptjs` hash, either:
  1. Register a real account directly at `http://localhost:3000/login` (**Register** tab) — recommended for end-to-end testing of UC07, voting, creating polls, and notifications; or
  2. Generate a short-lived dev JWT for any seeded user ID via `cd src/server && npm run token -- <userId> [USER|ADMIN]`.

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
