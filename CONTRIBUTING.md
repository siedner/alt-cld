# Contributing to alt.cld

Thanks for your interest in contributing to `alt.cld`!

## Development Setup

Zero external database is required for local development — `alt.cld` defaults to embedded PostgreSQL (PGlite) stored in `~/.alt-cld/pgdata`.

```bash
git clone https://github.com/siedner/alt-cld.git
cd alt-cld
npm install
npm run dev
```

Open `http://127.0.0.1:4310`.

To test against an external PostgreSQL database instead, set `DATABASE_URL` in `.env.local` (never commit `.env` or `.env.local`).

## Before Opening a Pull Request

Run the full verification suite:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Guidelines

- **Keep changes focused:** One logical feature or bug fix per pull request.
- **Official Cloudinary APIs only:** Do not add scrapers, undocumented console endpoints, or features designed to bypass Cloudinary plan or rate limits.
- **Protect secrets:** Never return raw `api_secret` values from profile listing endpoints, log credentials, or commit sample `.env`/CSV files containing real keys.
- **Agent-assisted contributions:** Contributions written with coding agents are welcome. Follow [AGENTS.md](./AGENTS.md), verify all checks locally, and ensure you understand and have tested every change in your PR.
- **Tests:** Add or update unit/route tests in `tests/` when changing server routes, security behavior, or transformation/usage logic.

## Reporting Bugs or Requesting Features

Use the GitHub issue templates in `.github/ISSUE_TEMPLATE/`. For security vulnerabilities, see [SECURITY.md](./SECURITY.md) instead of opening a public issue.
