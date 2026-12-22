# Image Generation & Transform Reference

Read this when constructing `generateImage` payloads (model selection, sizing, image-to-image references) or choosing common transformation chains in `alt.cld`.

## Generation Models (`generateImage`)

`payload` passed to `POST /api/cloudinary` (`action: "generateImage"`):

```json
{
  "prompt": "Studio product shot of a matte black espresso mug on travertine",
  "model": { "mode": "auto", "preference": "balanced" },
  "image_size": { "aspect_ratio": "16:9", "resolution": "1K" },
  "format": "png",
  "seed": 42,
  "target": { "target_type": "managed_asset", "public_id": "marketing/mug-01" }
}
```

Three mutually exclusive `model` selector shapes (combining `mode: "auto"` with `id` or `family` returns `400`):

- **Auto (recommended):** `{ "mode": "auto", "preference": "economy" | "balanced" | "quality" | "economy_fast" | "balanced_fast" | "quality_fast" }` (`*_fast` targets `<30s`; works on text-to-image and image-to-image up to 4 refs).
- **Family + Tier slot:** `{ "family": "nano-banana", "tier": "premium" }` — resolves to the current model in that slot (and edit variant automatically on `image_to_image`).
- **Exact ID:** `{ "id": "<model_id>" }` — works for every model; append `-edit` when sending `reference_images`.
- **Size:** Either `{ aspect_ratio, resolution }` (ratios `1:1`, `16:9`, `9:16`, `4:3`, `3:4`; resolutions `0.5K`, `1K`, `2K`, `4K`) or exact pixels `{ width, height }` (`64`–`4096` integers).
- **Target:**
  - Managed asset: `{ "target_type": "managed_asset", "public_id": "folder/name" }` (in `dynamic` folder mode, call `move` afterward to set `asset_folder`).
  - Temporary (expires): `{ "target_type": "temporary" }`.
- **Reference images (switches endpoint to `image_to_image`):**
  - Existing asset: `{ "source_type": "managed_asset", "asset_id": "<asset_id>" }` (uses `asset_id`, not `public_id`).
  - External URL: `{ "source_type": "url", "url": "https://..." }`.
  - Address references in `prompt` as `[1]`, `[2]`, etc.

### Family + Tier Slots

| Family | Tier | Text-to-image ID | Edit ID | Max Refs | Seed | Formats |
| --- | --- | --- | --- | --- | --- | --- |
| `nano-banana` | `standard` | `nano-banana-1` | `nano-banana-1-edit` | 4 | Yes | `png`, `jpeg`, `webp` |
| `nano-banana` | `premium` | `nano-banana-2.1` | `nano-banana-2.1-edit` | 4 | Yes | `png`, `jpeg`, `webp` |
| `flux` | `standard` | `flux-2-klein-9b` | `flux-2-klein-9b-edit` | 4 | Yes | `png`, `jpeg`, `webp` |
| `flux` | `premium` | `flux-2-pro` | `flux-2-pro-edit` | 4 | Yes | `png`, `jpeg` |
| `gpt-image` | `standard` | `gpt-image-2.6-flare` | `gpt-image-2.6-flare-edit` | 4 | No | `png`, `jpeg`, `webp` |
| `gpt-image` | `premium` | `gpt-image-2.6-sunburst` | `gpt-image-2.6-sunburst-edit` | 4 | No | `png`, `jpeg`, `webp` |
| `recraft` | `standard` | `recraft-v3` | `recraft-v3-edit` | 1 | No | omit `format` |
| `recraft` | `premium` | `recraft-v4` | — | 0 | No | omit `format` |
| `ideogram` | `standard` | `ideogram-v4-turbo` | — | 0 | Yes | `png`, `jpeg`, `webp` |
| `ideogram` | `premium` | `ideogram-v4-base` | — | 0 | Yes | `png`, `jpeg`, `webp` |
| `mai-image` | `standard` | `mai-image-2.7-flash` | `mai-image-2.7-flash-edit` | 4 | No | `png`, `jpeg`, `webp` |
| `mai-image` | `premium` | `mai-image-2.7` | `mai-image-2.7-edit` | 4 | No | `png`, `jpeg`, `webp` |

### Notable ID-Only Models (always send `{ "id": "..." }`)

| Model ID | Edit ID | Max Refs | Seed | Formats | Notes |
| --- | --- | --- | --- | --- | --- |
| `nano-banana-2-lite` | `nano-banana-2-lite-edit` | 4 | Yes | `png`, `jpeg`, `webp` | Fastest, lowest-cost Nano Banana |
| `nano-banana-3` | `nano-banana-3-edit` | 4 | Yes | `png`, `jpeg`, `webp` | Flagship Nano Banana, up to 4K |
| `flux-2-flash` | `flux-2-flash-edit` | 4 | Yes | `png`, `jpeg`, `webp` | Fast, economical FLUX |
| `flux-3` | `flux-3-edit` | 4 | No | `png`, `jpeg`, `webp` | Complex prompts & multilingual text |
| `gpt-image-2.5-flare` | `gpt-image-2.5-flare-edit` | 4 | No | `png`, `jpeg`, `webp` | Fast high-quality general purpose |
| `gpt-image-2` | `gpt-image-2-edit` | 4 | No | `png`, `jpeg`, `webp` | Campaign & marketing visuals |
| `recraft-v4.1-utility` | — | 0 | No | omit `format` | Faster, lighter Recraft |
| `recraft-v4.1-utility-pro` | — | 0 | No | omit `format` | High-res, cost-efficient Recraft |
| `seedream-5-lite` | `seedream-5-lite-edit` | 4 | No | omit `format` | Low-cost model up to 4K |
| `seedream-5-pro` | `seedream-5-pro-edit` | 4 | No | `png`, `jpeg`, `webp` | High-fidelity Seedream |
| `muse-image` | `muse-image-edit` | 4 | No | `png`, `jpeg`, `webp` | Precise multi-reference edits |
| `grok-imagine-image` | `grok-imagine-image-edit` | 3 | No | `png`, `jpeg`, `webp` | Stylized generation & edits |
| `qwen-image-3` | `qwen-image-3-edit` | 3 | Yes | `png`, `jpeg`, `webp` | Multilingual text & edits |

### Credits & Observed Costs

- Response places the generated asset at `data.assets[0]` (`model.id`, `storage.secure_url`, `storage.public_id`, `storage.asset_id`, `storage.version`, `storage.storage_type`, `width`, `height`, `bytes`, `format`, `seed`).
- Per-request credit cost is reported in `limits.addons_quota[]` (`{ type: "image_generation", used_by_request, remaining, limit }`).
- `altcld generate` records `credits_used` in `generation_history`; inspect observed per-model & per-resolution costs with `altcld costs` (or `GET /api/generations/costs`).

## Common Edit Transformation Chains

For complete Cloudinary transformation syntax, see `https://cloudinary.com/documentation/transformation_reference.md`.

Chain segments with `/` in order: source AI edits → cleanup → geometry → quality/format.

- **Optimize to WebP (keep original resolution):** `q_auto/f_webp` (with `--format webp` when saving)
- **Web optimize (delivery URL):** `c_limit,w_1600/f_auto/q_auto`
- **Web optimize (stored asset):** `c_limit,w_1600/q_auto` with `--format webp` (or `original`)
- **Square smart thumbnail:** `c_fill,g_auto,ar_1:1,w_400`
- **16:9 cover:** `c_fill,g_auto,ar_16:9,w_1280`
- **Remove background:** `e_background_removal` (save with `--format png` or `webp` to retain alpha)
- **Trim whitespace/transparency:** `e_trim`
- **Grayscale / upscale / restore:** `e_grayscale`, `e_upscale`, `e_gen_restore`
- **Generative remove (prompt):** `e_gen_remove:prompt_(<url-encoded text>)`
- **Generative remove (region, original px):** `e_gen_remove:region_(x_10;y_20;w_100;h_80)`
- **Generative replace:** `e_gen_replace:from_(<url-encoded>);to_(<url-encoded>)` (append `;preserve-geometry_true` to keep shape)
- **Generative background replace:** `e_gen_background_replace:prompt_(<url-encoded>)`
- **Generative fill (extend without upscaling):** `b_gen_fill,c_lpad,w_1920,h_1080` (optional `,g_<anchor>`)
- **Flatten transparency before saving:** `b_rgb:ffffff,c_pad,w_1.0`

Notes:
- Cloudinary stores audio files (`mp3`, `wav`, `ogg`, `m4a`, `aac`, `flac`) under `resource_type: "video"`.
- If a stored overwrite changes `jpg` → `webp`, update any hardcoded `.jpg` URLs.
