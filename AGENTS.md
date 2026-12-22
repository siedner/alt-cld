# AGENTS.md

Guide for coding agents contributing to `alt.cld`.

## Project Overview

`alt.cld` is a self-hosted alternative Media Library UI, Express API, CLI, and Agent Skill for Cloudinary accounts. It runs in three deployment modes:
1. **Zero-Docker local:** Embedded PostgreSQL via PGlite (`~/.alt-cld/pgdata`) when `DATABASE_URL` is unset.
2. **Docker Compose / external Postgres:** Standard `pg` Pool when `DATABASE_URL` is set.
3. **Vercel serverless:** Exported Express app via `api/index.js` + `vercel.json` (`maxDuration: 300`), requiring `DATABASE_URL` and `ALTCLD_AUTH_PASSWORD`.

## Repository Layout

- `src/`: React 18 + Vite + Tailwind frontend.
  - `src/pages/Dashboard.jsx`: main workspace view.
  - `src/components/altcld/`: feature UI (asset grid/table, folder tree, Transform Studio, Bulk Transform Review, AI Generate Studio, usage drilldowns, `LoginGate`, account dialogs).
  - `src/components/ui/`: minimal shadcn/Radix primitives (only keep components actively used).
  - `src/api/localClient.js`: frontend HTTP client for `/api/auth`, `/api/cloud-profiles`, and `/api/generations`.
  - `src/lib/`: transformation helpers, folder-mode utilities, usage cache, web optimization logic.
- `server/`: Express 5 API and database layer.
  - `server/app.js`: Express app factory (`createApp`), shared by `server/index.js`, `api/index.js`, and tests.
  - `server/index.js`: standalone HTTP server with graceful shutdown and `360_000ms` request timeout.
  - `server/db.js`: dual `pg` Pool / PGlite adapter exposing a unified `pool` interface.
  - `server/migrate-runner.js` & `server/migrations/`: idempotent SQL migrations auto-applied on startup / cold start.
  - `server/crypto.js`: optional AES-256-GCM secret encryption (`ALTCLD_ENCRYPTION_KEY`) and profile masking (`serializeProfile`).
  - `server/auth.js` & `server/routes/auth.js`: HttpOnly cookie sessions, Bearer auth, fail-closed public checks, and loopback Host/Origin CSRF protection.
  - `server/routes/cloud-profiles.js`, `server/routes/cloudinary.js`, `server/routes/generations.js`: core API routes.
- `api/index.js` & `vercel.json`: Vercel serverless entry point and routing config.
- `skills/alt-cld/`: portable Agent Skill (`SKILL.md`, `references/`, `scripts/altcld.mjs` CLI).
- `docs/`: configuration reference, screenshots, photo credits.
- `website/`: static landing page (plain HTML, CSS and JS, no build), deployed to Netlify with `netlify.toml`. Preview it with `npm run site`.
- `tests/`: Node built-in test runner (`node:test`) unit and integration tests.

## Engineering Invariants

1. **Protect secrets:** Never return raw `api_secret` from `GET /api/cloud-profiles`, `POST /api/cloud-profiles`, `PATCH /api/cloud-profiles/:id`, or `PUT /api/cloud-profiles/:id/default`. Use `serializeProfile()` and keep reveal scoped to `GET /api/cloud-profiles/:id/credentials`.
2. **Preserve all 3 deployment modes:** Keep SQL migrations compatible with both PostgreSQL and PGlite, avoid relying on local disk persistence in serverless mode, and preserve fail-closed auth on public deployments.
3. **Official Cloudinary APIs only:** Only call documented Cloudinary REST endpoints (`api.cloudinary.com/v1_1`, `api.cloudinary.com/v2/generate`, `res.cloudinary.com`). Never add scrapers or features that bypass Cloudinary plan limits.
4. **Never commit secrets or machine-specific paths:** Keep `.env`, `.env.local`, and `/server/private/` untracked.
5. **Every screen works at 360px wide and by touch:** below `lg` the sidebar is a drawer, below `xl` the inspector overlays. Hover-only controls need a touch path.
6. **Keep tests & CLI in sync:** Update `skills/alt-cld/references/api.md` and `skills/alt-cld/scripts/altcld.mjs` when changing `/api/*` contracts.

## Verification

Run all four checks before finishing code changes:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
