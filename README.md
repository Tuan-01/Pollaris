# Pollaris

## Project Information
- **Project Name:** Pollaris
- **Group:** Group 05
- **Course:** Introduction to Software Engineering
- **Institution:** Faculty of Information Technology – VNU-HCM University of Science (HCMUS)

---

## Team Members

| Student ID | Full Name |
| :---: | :--- |
| **24127579** | Nguyễn Thành Tuân |
| **24127316** | Mạc Văn Hải An |
| **24127511** | Trần Hữu Phước |
| **24127059** | Dư Bá Khoa |

---

## About Pollaris

**Pollaris** (a blend of *Poll* and *Polaris* — the North Star) is a community-driven decision-support web application designed to help users navigate everyday dilemmas and make informed choices.

### Problem & Mission
When seeking advice on social media, opinions are often scattered across long comment threads, unstructured, and difficult to evaluate. Pollaris addresses this challenge by providing an organized, interactive platform where users can gather diverse community perspectives, visualize consensus, and find the right direction when faced with tough decisions.

### Key Features
- **Poll Creation & Secure Voting:** Create polls with customizable options, image attachments, and expiration countdowns; cast votes with strict concurrency control and real-time visualization.
- **In-depth Community Discussions:** Share arguments, reply in threads, and tag comments with specific options to provide clear context.
- **AI Opinion Summary:** Analyzes community feedback on demand to generate grounded summaries highlighting prevailing sentiments and a structured pros & cons breakdown for each option.
- **AI Decision Assistant:** Delivers tailored, objective recommendations by cross-referencing individual constraints (budget, preferences, time limits) with community insights.
- **Search, Discovery & Result Sharing:** Filter polls by category and popularity, bookmark favorite polls, and generate shareable decision cards for social media.

---

## Backend (`src/server/`)

Express + TypeScript REST API, PostgreSQL 16 via Prisma ORM.

### Run locally

```bash
docker compose up -d                 # db on :5432, db-test on :5433
cd src/server
npm install
cp .env.example .env                 # then set a long random JWT_SECRET
cp .env.test.example .env.test
npx prisma migrate deploy            # apply migrations (use `prisma migrate dev` when changing the schema)
npm run prisma:seed                  # optional sample users + poll
npm run dev                          # http://localhost:4000
npm test                             # needs the db-test container
```

Without Docker, point `DATABASE_URL` in `.env` / `.env.test` at any PostgreSQL 16 instance
(the test database name must contain `test`; the suite truncates every table).

### Endpoints (current)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/polls` | Bearer JWT | Create a poll with 2–10 options (UC02) |
| GET | `/api/polls/:id` | optional | Poll detail, viewer's vote, results per result policy |
| POST | `/api/polls/:id/vote` | Bearer JWT | Cast a single-choice vote atomically (UC06) |

Errors are returned as `{ "error": { "code", "message", "details?" } }`.
Vote errors: `409 ALREADY_VOTED`, `409 POLL_CLOSED`, `400 INVALID_OPTION`, `404 POLL_NOT_FOUND`, `401 UNAUTHORIZED`.

### Voting integrity (NFR-06)

- `votes` has `UNIQUE (poll_id, user_id)`: PostgreSQL itself rejects a second vote by the same user.
- `votes (option_id, poll_id)` is a composite foreign key to `poll_options (id, poll_id)`, so a vote can only point to an option of the same poll.
- Vote insert + `vote_count = vote_count + 1` run in one `prisma.$transaction`; the poll row is locked `FOR SHARE` and checked against the database clock, so votes racing with closure are either fully counted or rejected.
- `CHECK (vote_count >= 0)` and other CHECK constraints are in `src/server/prisma/migrations/*_init/migration.sql`.

### JWT contract (for the Auth module)

The API verifies HS256 tokens signed with `JWT_SECRET`, payload `{ "sub": "<user uuid>", "role": "USER" | "ADMIN" }`.
Until login exists: `npm run token -- <userId>` prints a 24h dev token.

### Shared enums

- `PollCategory`: `TECHNOLOGY, TRAVEL, FOOD, ENTERTAINMENT, SPORTS, LIFESTYLE, COMMUNITY, GENERAL`
- `PollVisibility`: `PUBLIC, UNLISTED`
- `ResultPolicy`: `ALWAYS, AFTER_VOTE, AFTER_CLOSE`
- `PollStatus`: `ACTIVE, CLOSED` (an ACTIVE poll past its deadline is reported as `isOpen: false`)
