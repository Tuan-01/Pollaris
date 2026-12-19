# Pollaris — Production Cloud Deployment and CI/CD

Owner: Dư Bá Khoa (24127059) — Group 05, PA5

## Deployment status

Configuration prepared; deployment and GitHub Actions execution are pending until the team merges the application modules and provisions the services. Replace the following placeholders only with verified live public URLs; never add credentials.

| Resource | URL |
| --- | --- |
| Frontend (Vercel) | Pending |
| Backend (Render) | Pending |
| Health endpoint | Pending |
| GitHub Actions | https://github.com/Tuan-01/Pollaris/actions |

## Architecture

Browser → Vercel (Next.js, root src/client) → Render (Express, root src/server) → Neon (PostgreSQL 16, TLS).
Render also communicates with Google Gemini using a server-side key. GitHub Actions validates PRs and main pushes with a disposable PostgreSQL 16 service. The production database is never used by CI.

## Deployment prerequisites

- Merge the AI/moderation and remaining team modules into main after review and CI.
- Verify that the complete Prisma schema, migrations, real comment API, hidden-content rules and final demo seed are present. Never modify files outside assigned ownership.
- Confirm the team has authorized hosting costs and GitHub app access. Free plans are intended for a student demo; they have resource limits and may sleep. Do not select paid plans without approval.
- Use Node.js 24 across CI and hosts; verify package engines do not override the selected runtime.
- Confirm Express listens on the environment's PORT, reachable on 0.0.0.0. Ask the owner of shared index/app configuration if a binding change is needed.

## 1. GitHub Actions

Workflow: .github/workflows/ci.yml. Runs on PRs targeting main, pushes to main, and manual dispatch when workflow is on the default branch.
Backend installs pinned dependencies, generates Prisma, migrates an isolated pollaris_test database, typechecks, builds, and runs Jest with coverage.
Frontend installs pinned dependencies, typechecks, and builds. Both checks must pass before production integration. The workflow's credentials are throwaway CI-only values. No production secrets are referenced.

Open repository > Actions > Pollaris CI; review both job results and save screenshots of actual results. Request that the maintainer require both checks before merge. If full-project tests or coverage fail, communicate the exact failure to the responsible file owner. This workflow does not claim E2E coverage.

## 2. PostgreSQL on Neon

1. Open https://console.neon.tech/ and create a project, e.g. pollaris-production, choosing PostgreSQL 16 if offered.
2. Pick a region reasonably close to Render Singapore if available; check any region or usage limits.
3. Use the Connect dialog to get the direct (non-pooler) PostgreSQL connection string, including sslmode=require.
4. Store it securely and enter it only in Render Environment as DATABASE_URL. The existing Prisma datasource uses DATABASE_URL directly; a direct connection permits migrate deploy without a new datasource field. Limit connection count if needed.
5. Do not paste passwords or connection strings into issues, Git, frontend settings, screenshots or chat.

## 3. Render backend

Use one method, not both:
- Blueprint: after render.yaml is merged to main, go to the Render dashboard, create a Blueprint from the team repository, select main and enter requested environment values.
- Manual: create a Web Service linked to the team repository and supply the same settings below; choose auto-deploy when CI checks pass.

| Setting | Value |
| --- | --- |
| Branch | main |
| Root Directory | src/server |
| Runtime | Node |
| Build Command | npm ci --include=dev && npx prisma generate && npm run build |
| Start Command | npx prisma migrate deploy && npm start |
| Health Check Path | /api/health |
| Plan | Free for academic demo, subject to limits |
| Region | Singapore, if available |

Environment:
| Key | Purpose |
| --- | --- |
| NODE_VERSION | 24.22.1 (or supported compatible 24.x patch) |
| NODE_ENV | production |
| DATABASE_URL | Private Neon direct URL with TLS |
| JWT_SECRET | Random secret, at least 32 characters. Blueprint generates it; manual creation uses a securely generated value. |
| CORS_ORIGIN | Exact Vercel production origin, no path or trailing slash |
| GEMINI_API_KEY | Private server-only Gemini credential |
| GEMINI_MODEL | An available Gemini model compatible with the team's SDK |
| PORT | Render supplies this automatically |

For the initial backend creation, if Vercel URL is not yet known, use a temporary non-serving origin such as https://placeholder.invalid, then replace it with the exact deployed frontend URL and redeploy. Do not use wildcard CORS. If no Gemini key is available, leave it unset/empty in manual setup; the AI module will use its unavailable fallback; configure a real model/key before testing AI.

Verify the logs show successful migrate deploy and server startup, then open the assigned HTTPS backend URL with /api/health appended. The expected response is {"status":"ok"}. This checks HTTP liveness, not database connectivity; verify DB-backed routes separately.

## 4. Vercel frontend

1. Open https://vercel.com/new and import Tuan-01/Pollaris using authorized GitHub access.
2. Choose Next.js as the framework; set root directory to src/client and production branch to main. Use Node.js 24.x.
3. Set NEXT_PUBLIC_API_URL to the exact assigned HTTPS Render origin, without a trailing slash or /api path. The client appends /api itself.
4. Use npm ci for installation and npm run build for build if overrides are needed; keep Next.js output directory default.
5. Deploy. Update Render CORS_ORIGIN to the actual Vercel origin and redeploy Render. Changes to NEXT_PUBLIC_API_URL require a frontend redeployment.
6. Ensure Vercel's production branch tracks main; protect main with required CI checks. Vercel may build branch previews; the production-only CORS setting intentionally blocks other preview origins unless the team sets up an isolated preview backend.

## 5. One-time seed and verification

Do not expose predictable demo/admin credentials on a public deployment. Confirm the final seed is safe, approved and uses hashed passwords; rotate any default admin password before publishing. The uploaded baseline seed only had placeholder password hashes and lacked an admin account and realistic comments; ask the database owner to complete it first.

Migration runs at backend startup. Execute the final approved seed once from a trusted local terminal (src/server), using the verified cloud DATABASE_URL only for the seed command, then remove the temporary setting. Use npx prisma db seed. Never run npm test, resetDb, prisma migrate reset or destructive database commands on production. On a free Render plan do not assume shell access is available.

Verify:
- Backend /api/health returns status ok.
- Register/sign in with a dedicated test account, create poll, verify persisted data and vote.
- Verify reporting, admin moderation and hidden content visibility after team integration.
- Request AI analysis using real approved Gemini credentials and at least three distinct valid comments; repeat to confirm cached response.
- Inspect browser Network for HTTPS and CORS errors; do not capture secrets.
- Record actual Vercel/Render URLs and CI execution status in this document.

## 6. Redeployment and troubleshooting

- Merge reviewed changes to main. GitHub Actions runs automatically. Render Blueprint sets autoDeployTrigger=checksPass; Vercel Git integration deploys the production branch. Use required PR checks to prevent known-bad merges.
- Render migration errors: inspect logs; coordinate with database owner instead of changing deployed migration history.
- Prisma connection errors: check direct URL, credentials, SSL and DB status.
- CORS: check exact Vercel origin and redeploy backend after environment edits.
- Vercel cannot import repository: ask Tuân to authorize the GitHub integration or create the project from the account with repository ownership. Never share account credentials.
- Cloud API key failure: verify model and key in provider dashboard, never expose it in client-side environment.
- Free Render web services can sleep after inactivity. Before a live demo open /api/health around 10 minutes in advance and verify it is warm immediately before presenting. A slow initial request can be a cold start.
- Container alternative: from src/server build with docker build -t pollaris-api . and supply env vars privately at runtime. Dockerfile is optional; the primary Render deployment uses the Node runtime. Docker image validation remains pending.

## References
- https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers
- https://render.com/docs/blueprint-spec
- https://render.com/docs/web-services
- https://render.com/docs/free
- https://vercel.com/docs/builds/configure-a-build
- https://vercel.com/docs/git
