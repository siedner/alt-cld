---
name: alt-cld
description: >-
  Interact with an alt.cld server to discover configured Cloudinary accounts,
  retrieve credentials (cloud_name, api_key, api_secret, CLOUDINARY_URL), check
  account usage and image-generation quotas, inspect folder mode (fixed vs.
  dynamic), and execute end-to-end Cloudinary media workflows (search, folders,
  uploads, AI image generation, single/bulk stored transforms, CDN invalidation,
  and delivery URL export). Use whenever a task involves an alt.cld workspace or
  its configured Cloudinary accounts.
---

# alt.cld — Cloudinary Accounts, Credentials & Media Operations

`alt.cld` is a self-hosted alternative UI and HTTP API for managing your own Cloudinary accounts. Use the bundled zero-dependency CLI at [scripts/altcld.mjs](./scripts/altcld.mjs) (Node 20+) as your entry point for inspecting configured accounts, retrieving credentials safely, checking quota headroom, and running media operations.

## 1. Connecting to `alt.cld`

- **Base URL detection:** `$ALTCLD_URL` → `http://127.0.0.1:4310` (Docker Compose, `npm run dev`, or `npm start`) → `http://127.0.0.1:4311` (`npm run dev:api`).
- **Authentication (when enabled on remote/Docker/Vercel deployments):** Set `ALTCLD_TOKEN` (matching `ALTCLD_API_TOKEN` or `ALTCLD_AUTH_PASSWORD` on the server) or pass `--token <value>`. Loopback-only local instances without `ALTCLD_AUTH_PASSWORD` require no token.
- **Health check:**
  ```bash
  node <skill-dir>/scripts/altcld.mjs health
  ```
- **If unreachable:** Start `alt.cld` locally with `npm run dev`, `npm start`, or `docker compose up -d`, or point `ALTCLD_URL` at your running instance, then re-run `health`.
- **Account selector (`--account`):** Matches `label`, `cloud_name`, `id`, or `email` (case-insensitive). Required on mutating commands and `creds`; read-only commands default to the active default account. Add `--json` to any command for structured output.

## 2. Discovering Accounts & Retrieving Credentials

1. **List configured clouds (secrets are never returned by default):**
   ```bash
   node <skill-dir>/scripts/altcld.mjs accounts --active-only
   ```
2. **Check usage & image-generation quota for your target environment:**
   ```bash
   node <skill-dir>/scripts/altcld.mjs usage --account <name>
   # Or inspect all enabled environments at once:
   node <skill-dir>/scripts/altcld.mjs usage --all
   ```
3. **Check folder mode (`fixed` vs `dynamic`) before uploading, searching, or moving by folder:**
   ```bash
   node <skill-dir>/scripts/altcld.mjs folder-mode --account <name>
   ```
4. **Retrieve credentials (`cloud_name`, `api_key`, `api_secret`, `CLOUDINARY_URL`):**
   - **Inject into a subshell without printing secrets to chat/logs (preferred for SDK scripts):**
     ```bash
     set -a && source <(node <skill-dir>/scripts/altcld.mjs creds --account <name> --reveal --env) && set +a
     ```
   - **Append into a gitignored `.env.local`:**
     ```bash
     node <skill-dir>/scripts/altcld.mjs creds --account <name> --reveal --env >> .env.local
     ```
   - **Structured JSON:**
     ```bash
     node <skill-dir>/scripts/altcld.mjs creds --account <name> --reveal --json
     ```
   - Credential reveal uses `GET /api/cloud-profiles/:id/credentials` and respects `ALTCLD_DISABLE_CREDENTIAL_REVEAL=true` if the server admin disabled it.

### Secret Hygiene Rules

- **Never echo `api_secret` or `CLOUDINARY_URL`** in chat responses, logs, or committed files unless the user explicitly asks to view them.
- **Verify `.gitignore`** covers `.env` / `.env.local` before writing secrets to disk, and never place `api_secret` in client-side (`VITE_*`, `NEXT_PUBLIC_*`) variables.

## 3. Command Reference

Run `node <skill-dir>/scripts/altcld.mjs --help` for full flag syntax.

| Goal | Command |
| --- | --- |
| Server health & storage mode | `health` |
| List saved accounts (secrets masked) | `accounts [--active-only]` |
| Get credentials / `.env` block | `creds --account <name> --reveal [--env \| --json]` |
| Update label, email, or disable/enable | `update-account --account <name> [--label ...] [--email ...] [--disable \| --enable]` |
| Check account & image-gen usage | `usage [--account <name> \| --all] [--refresh] [--date <dd-mm-yyyy>]` |
| Inspect folder mode (`fixed` vs `dynamic`) | `folder-mode --account <name>` |
| List / create / delete folders | `folders`, `create-folder`, `delete-folder --yes` |
| Search / list assets | `search [--account <name>] [--folder <path>] [--query <text>] [--type image\|video\|raw] [--format <ext>] [--expression <expr>] [--max 100]` |
| Upload local file or remote URL | `upload-file --account <name> --file <path> [--folder <path>] [--public-id <id>] [--overwrite --yes]` / `upload-url --account <name> --url <url> [...]` |
| Export delivery or download URLs | `urls [--account <name>] [--folder <path> \| --public-ids a,b \| --expression <expr>] [--transform <chain>] [--download] [--output text\|json\|csv]` |
| Generate image (text-to-image or edit) | `generate --account <name> --prompt <text> [--ref-id <asset_id>] [--ref-url <url>] [--folder <path>] [--public-id <id>] [--auto economy\|balanced\|quality\|*_fast \| --family nano-banana --tier premium \| --model-id <id>] [--aspect 16:9] [--resolution 1K] [--format png\|jpeg\|webp] [--temporary]` |
| Observed model credit costs | `costs` |
| Single stored transform | `transform --account <name> --public-id <id> --transform <chain> [--format original\|webp\|png] (--to <new_id> \| --overwrite --yes)` |
| Bulk stored transform (dry-run by default) | `bulk-transform --account <name> (--public-ids a,b \| --folder <path> \| --expression <expr>) --transform <chain> [--format original\|webp\|png] [--suffix -edited \| --overwrite] [--yes]` |
| Move, rename, delete, CDN invalidate | `move`, `rename`, `delete --yes`, `invalidate` |
| Generation history (with recorded credits) | `history [--account <name>]` |

## 4. Operational Safety & Invariants

1. **Dry-run before destructive actions:** For `bulk-transform`, `transform --overwrite`, `delete`, and `delete-folder`, run **without `--yes`** first, review target account (`label` + `cloud_name`), asset count, skipped non-`upload` assets, format changes, and preview URLs, and confirm with the user before overwriting originals or deleting. Prefer `--to` / `--suffix` copies unless overwrite was explicitly requested.
2. **Delivery vs. stored transforms (`f_auto`):** `f_auto` only works on delivery URLs (`urls --transform ".../f_auto/q_auto"`). When baking a stored asset via `transform` or `bulk-transform`, `altcld.mjs` strips `f_auto` — specify `--format original`, `webp`, or `png` (use `png` or `webp` after `e_background_removal` to preserve transparency).
3. **Only `type: "upload"` assets can be overwritten in place:** `private`, `authenticated`, and `fetch` assets are skipped by `bulk-transform`.
4. **Respect `fixed` vs. `dynamic` folder mode:** `altcld.mjs` detects folder mode automatically (`asset_folder` in `dynamic`, path prefix in `public_id` in `fixed`).
5. **Respect disabled accounts:** Disabled profiles (`is_disabled: true`) still work with `accounts`, `creds --reveal`, `update-account`, and `history`, but are skipped by `usage --all` and return `403` on `/api/cloudinary` until re-enabled.
6. **Search indexing lag:** Cloudinary Search can lag a few seconds after writes; rely on the returned `public_id`, `asset_id`, `version`, and `secure_url` immediately, and include `v<version>/` or run `invalidate` after overwrites.
7. **Cloudinary Terms compliance:** Use multi-account features strictly for legitimate multi-environment (`dev`/`staging`/`prod`) or client/agency clouds in compliance with Cloudinary's Terms of Use and Acceptable Use Policy.

## References

- **Raw `alt.cld` HTTP API contracts, auth, and error codes:** [references/api.md](./references/api.md)
- **Image generation models (`auto`, family+tier, exact ID) and common edit chains:** [references/generate-and-transform.md](./references/generate-and-transform.md)
- **Official Cloudinary documentation:** `https://cloudinary.com/documentation` (and Markdown index at `https://cloudinary.com/documentation/llms.txt`)
