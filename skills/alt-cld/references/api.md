# alt.cld HTTP API Reference

Read this when calling the HTTP API directly (e.g., from a script or `curl`) instead of [../scripts/altcld.mjs](../scripts/altcld.mjs).

- **Default local base URLs:** `http://127.0.0.1:4310` (Docker Compose, `npm run dev`, or `npm start`) or `http://127.0.0.1:4311` (`npm run dev:api`).
- **Health check:** `GET /api/health` → `{ "name": "alt.cld", "database": "...", "storage": "pglite" | "postgres", "authRequired": boolean, "encryptionEnabled": boolean }`.
- **Auth:**
  - Local loopback without `ALTCLD_AUTH_PASSWORD`: unauthenticated on `127.0.0.1` / `localhost` (cross-origin mutations and non-loopback `Host` headers are rejected with `403`).
  - When `ALTCLD_AUTH_PASSWORD` is configured (required on Vercel / public deployments): authenticate via `POST /api/auth/login` (sets `HttpOnly` `altcld_session` cookie) or pass `Authorization: Bearer <ALTCLD_API_TOKEN or ALTCLD_AUTH_PASSWORD>`.
- Errors return JSON `{ "error": "..." }`.

## Authentication (`/api/auth`)

| Method & Path | Purpose | Notes |
| --- | --- | --- |
| `GET /api/auth/status` | Check auth/setup state | Returns `{ authRequired, authenticated, misconfigured, missingEnv, encryptionEnabled, storage }`. |
| `POST /api/auth/login` | Sign in with password | `{ password }` → sets `altcld_session` HttpOnly cookie (rate-limited). |
| `POST /api/auth/logout` | Sign out | Clears `altcld_session` cookie. |

## Cloud Profiles (`/api/cloud-profiles`)

| Method & Path | Purpose | Body / Notes |
| --- | --- | --- |
| `GET /api/cloud-profiles` | List profiles ordered by `sort_order, created_date` | Returns masked profiles (`has_api_secret`, `api_secret_hint`) — never returns raw `api_secret`. |
| `GET /api/cloud-profiles/:id/credentials` | Reveal credentials for one profile | Returns `{ id, label, cloud_name, email, api_key, api_secret, is_default, is_disabled, cloudinary_url }`. Returns `403` when `ALTCLD_DISABLE_CREDENTIAL_REVEAL=true`. |
| `POST /api/cloud-profiles` | Create profile | Required: `label`, `cloud_name`, `api_key`, `api_secret`. Optional: `email`, `is_default`, `is_disabled`, `sort_order`, `logo_bg`, `logo_fg`. Encrypts `api_secret` when `ALTCLD_ENCRYPTION_KEY` is set. |
| `PATCH /api/cloud-profiles/:id` | Update profile fields | Any subset of editable fields. Omitting or leaving `api_secret` blank preserves the stored secret. Send `email: ""` or `null` to clear. |
| `PUT /api/cloud-profiles/:id/default` | Set default profile | Rejects disabled profiles with `400`. |
| `DELETE /api/cloud-profiles/:id` | Delete profile | Returns `204`. Promotes the next enabled profile if deleting the default. |
| `POST /api/cloud-profiles/test-connection` | Check credentials without saving | `{ cloud_name, api_key, api_secret?, profileId? }` → `{ ok: true, folder_mode, plan, credits, assets }`, or `{ error, field? }` where `field` names the value to fix. Uses saved secret when `profileId` is passed and `api_secret` is blank. |

## Cloudinary Proxy (`POST /api/cloudinary`)

Every request takes `{ "action": "<name>", "profileId": "<uuid>", ...params }`. Requests targeting a profile with `is_disabled: true` fail with `403` before contacting Cloudinary.

| Action | Key Parameters | Notes |
| --- | --- | --- |
| `folderMode` | — | Returns `{ folder_mode: "fixed" \| "dynamic" }`, cached 5 min per credential. |
| `ping` | — | Cloudinary Admin API ping. |
| `usage` | `date?`, `refresh?` | Cached per credential (5 min live, 1 hr yesterday, 24 hr older UTC days; 15s timeout). |
| `usageHistory` | `days?` (1–90, default 30), `refresh?` | Fetches completed UTC daily `/usage?date=` snapshots (concurrency 5, stops early on 420/429). |
| `storageSummary` | `refresh?` | Searches up to 500 assets sorted by `bytes` desc (cached 5 min) and aggregates totals by media type, format, and top 15 largest assets. |
| `transformations` | `max_results?` (1–500), `next_cursor?` | Lists named and unnamed transformations. |
| `transformationDetail` | `transformation`, `max_results?`, `next_cursor?` | Fetches detail and cached derived assets for a transformation string. |
| `search` | `expression?`, `max_results?` (1–500), `next_cursor?`, `sort_by?` | Includes `context` and `metadata`. Use `folder="..."` in `fixed` mode, `asset_folder="..."` in `dynamic` mode. |
| `folders` | `folder?` | Lists root folders or immediate children of `folder`. |
| `createFolder` | `folder` | Creates folder path. |
| `deleteFolder` | `folder` | Deletes an empty folder. |
| `rename` | `from_public_id`, `to_public_id`, `resource_type?` | Signed rename (`overwrite: "true"`). Moves assets in `fixed` mode; renames public ID in both modes. |
| `move` | `public_id`, `folder`, `resource_type?`, `type?` | **Dynamic folder mode only.** Updates `asset_folder` without changing `public_id`. |
| `copyToFolder` | `assetId`, `folder` | Copies a public `upload` asset into `folder` with automatic unique `-copy` suffixing. |
| `copyToAccount` | `assetId`, `destinationId` | Copies a public `upload` asset into another enabled profile without overwriting existing IDs. |
| `delete` | `public_ids` (string[]), `resource_type?` | Deletes `type: "upload"` assets in chunks of 100. |
| `checkExists` | `ids` (`[{ public_id, resource_type? }]`) | Checks existence of `upload` assets in chunks of 100. |
| `uploadUrl` | `url`, `folder?`, `public_id?`, `resource_type?`, `overwrite?`, `invalidate?` | Maps `folder` according to the cloud's folder mode. |
| `signUpload` | `folder?`, `public_id?`, `overwrite?`, `invalidate?`, `use_filename?`, `unique_filename?`, `timestamp?` | Returns signed parameters for direct browser/CLI upload to Cloudinary. |
| `applyTransform` | `source_public_id`, `transformation`, `public_id?`, `folder?`, `resource_type?`, `output_format?` (`png`\|`webp`\|`original`), `overwrite?`, `tags?` | Runs `POST /:type/explicit`, downloads the eager output, and uploads as a copy or overwrite. |
| `invalidateUrls` | `urls` (string[]) | Invalidates CDN cache for the supplied delivery URLs on the active cloud. |
| `generateImage` | `payload` (object with `prompt`) | Calls Cloudinary Image Generation API v2 (`text_to_image` or `image_to_image`, 300s timeout). |

## Generation History & Observed Costs (`/api/generations`)

- `GET /api/generations?profileId=<uuid>` — Latest 50 rows for a profile.
- `GET /api/generations/costs` — Up to 1,000 recent samples with recorded `credits_used > 0` for observed per-model & per-resolution pricing.
- `POST /api/generations` — `{ profileId, prompt, settings, result }`.
- `DELETE /api/generations/:id` — Delete a history entry (`204`).

## Delivery URL Conventions

- **Plain:** `https://res.cloudinary.com/<cloud>/<resource_type>/upload/<public_id>[.<format>]`
- **Transformed (version-pinned):** `https://res.cloudinary.com/<cloud>/<resource_type>/upload/<transform>/[v<version>/]<public_id>[.<format>]`
- **Forced download:** Prepend `fl_attachment/` for `image` and `video`; omit for `raw`.
