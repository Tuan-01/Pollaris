# Pollaris Frontend (`src/client`)

Next.js 14 (App Router) + React 18 + TypeScript + Tailwind CSS + Axios + Recharts frontend for Pollaris Sprint 4 (UC02 Poll Creation & UC06 Voting and Live Results).

## Quick Start

1. Make sure PostgreSQL and the backend API (`src/server`) are running on `http://localhost:4000`:
   ```bash
   docker compose up -d
   cd src/server
   npm install
   npx prisma migrate deploy
   npm run db:seed
   npm run dev
   ```

2. Configure and start the frontend:
   ```bash
   cd src/client
   cp .env.example .env.local
   npm install
   npm run dev
   ```

3. Open [http://localhost:3000](http://localhost:3000) in your browser.
   - Click **Sign In** in the navbar to switch between seeded users (`alice`, `bob`, `carol`) or paste a custom JWT from `src/server` (`npm run token -- <userId>`).
   - Visit `/create` to author and publish a new poll (UC02).
   - Open any poll at `/polls/<uuid>` to cast a single-choice vote and inspect live percentage bars & Recharts bar chart (UC06).
