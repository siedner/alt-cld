<div align="center">

<img src="./website/img/cow.webp" width="430" alt="A highland cow with its fringe over its eyes, inspecting a slide through a loupe at a light table">

# alt.cld

**Cloudinary has a great API. This is a UI to match.**

An unofficial, open-source alternative to Cloudinary's Media Library.<br>
Runs on your machine, talks to your accounts, and works on your phone.

[![CI](https://github.com/siedner/alt-cld/actions/workflows/ci.yml/badge.svg)](https://github.com/siedner/alt-cld/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0E6A71.svg)](./LICENSE)

[Website](https://alt-cld.netlify.app) · [Get started](#get-started) · [What you get](#what-you-get) · [For agents](#for-agents-and-scripts) · [Configuration](./docs/configuration.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/library-dark.webp">
  <img src="./docs/images/library-light.webp" alt="A folder of travel photos in alt.cld, with the folder tree on the left and the asset inspector open on the right">
</picture>

## Why this exists

Cloudinary is very good at storing, transforming and delivering media. Then you open the Media Library to rename one file, and you have time to think about your choices.

`alt.cld` is for people who live in that screen. It uses the same official APIs and your own keys, and tries to stay out of the way: folders on the left, files in the middle, details on the right, a keyboard shortcut for most of it.

## What you get

### All your accounts, at the same time

You have production, staging, and four clients. You should not also need four browser profiles and a good memory.

Add each account once and switch from a single menu, with the credits left on every one of them in plain view. Copy assets straight from one account to another. Park the ones you aren't using without deleting their keys.

<img src="./docs/images/accounts.webp" alt="The account menu, listing five accounts with the share of credits each has used">

### A media library that fits on a phone

Somebody always needs a logo while you're standing in a queue. The usual media library on a phone is, let's say, a desktop experience.

Here the whole app is built for small screens too: browse, search, select, move, crop with your thumb, copy the link, put the phone away.

<img src="./docs/images/mobile.webp" alt="Four phone screens: the asset grid, the account menu, the asset inspector, and cropping a photo in Studio">

### Edits you can see before you make them

**Studio** stacks crops, background removal, generative fill and format changes, and shows you the result and the exact transformation string as you go.

<img src="./docs/images/studio.webp" alt="Cropping a photo of a camera in Studio">

**Bulk Transform** does the same to a whole selection. You get before and after for every image, and originals are only replaced once you've reviewed them and typed that you mean it.

<img src="./docs/images/bulk-transform.webp" alt="Eight product photos previewed before and after a grayscale transformation">

### Where the credits went

Daily history, broken down by transformations, bandwidth and storage, plus the largest files and the transformations behind the numbers. Useful around the 28th of the month.

<img src="./docs/images/usage.webp" alt="Thirty days of credit usage as a stacked bar chart">

### And the rest

- **Image generation** with text prompts and reference images, a history, and the credits each model has really cost you.
- **Both folder modes.** Fixed and dynamic folders are detected per account, so uploads and moves land where you expect.
- **Grid and table views**, drag and drop, uploads by file or URL, CDN invalidation, CSV export.
- **Keyboard first.** <kbd>/</kbd> to search, <kbd>A</kbd> to select all, <kbd>M</kbd> to move, <kbd>?</kbd> for the others.
- **Light and dark**, both designed so your photos are the loudest thing on screen.

## Get started

You need [Node.js 20+](https://nodejs.org) and a Cloudinary account's cloud name, API key and API secret.

```bash
git clone https://github.com/siedner/alt-cld.git
cd alt-cld
npm install
npm run build
npm start
```

Open **http://127.0.0.1:4310** and paste in your cloud name, API key and API secret, or your whole `CLOUDINARY_URL`. It shows you where to find them. There is no database to set up: an embedded PostgreSQL keeps everything in `~/.alt-cld`.

<img src="./docs/images/connect.webp" alt="The first screen: three boxes for the cloud name, API key and API secret, beside a sketch of the Cloudinary page they come from">


<details>
<summary><b>Docker Compose</b></summary>

<br>

```bash
docker compose up --build -d
```

Runs the app and PostgreSQL 17 on `127.0.0.1:4310`, with data in a named volume. No `.env` needed; copy `.env.example` to `.env` if you want to change the defaults.

</details>

<details>
<summary><b>Vercel</b></summary>

<br>

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsiedner%2Falt-cld&env=DATABASE_URL,ALTCLD_AUTH_PASSWORD,ALTCLD_ENCRYPTION_KEY&envDescription=Connect%20a%20PostgreSQL%20database%20(e.g.%20Neon%20or%20Supabase)%20and%20set%20a%20strong%20password%20and%20encryption%20key.&project-name=alt-cld)

Set three variables. Until the first two exist, the deployment refuses to answer.

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | A PostgreSQL connection string, from Neon or Supabase for example |
| `ALTCLD_AUTH_PASSWORD` | The password for your workspace |
| `ALTCLD_ENCRYPTION_KEY` | A long passphrase that encrypts stored API secrets |

</details>

<details>
<summary><b>Opening it on your phone</b></summary>

<br>

By default only your own computer can reach `alt.cld`. To use it from a phone, deploy it to Vercel, or put it on a private network such as [Tailscale](https://tailscale.com):

```bash
LISTEN_HOST=0.0.0.0 ALTCLD_AUTH_PASSWORD="a long password" npm start
```

It won't serve anything beyond your machine without a password. Plain HTTP doesn't encrypt that password in transit, so keep this to networks you trust.

</details>

## Your keys

`alt.cld` holds API secrets, so it is careful with them:

- They are stored in your database and used by your server. There is no `alt.cld` service, account or telemetry.
- The UI only ever sees the last four characters.
- Set `ALTCLD_ENCRYPTION_KEY` to encrypt them at rest.
- Anything reachable from a network needs a password, or it stays shut.

More in [SECURITY.md](./SECURITY.md) and the [configuration reference](./docs/configuration.md).

## For agents and scripts

The repo includes a dependency-free CLI and an [Agent Skill](./skills/alt-cld/SKILL.md), so Claude Code, Codex and friends can find the right account, check its credits and run a pipeline without you pasting keys into a chat.

```bash
npx skills add siedner/alt-cld
```

Or use the CLI yourself:

```bash
alias altcld="node $PWD/skills/alt-cld/scripts/altcld.mjs"

altcld usage --all
altcld search --account staging --folder marketing
altcld bulk-transform --account staging --folder raw \
  --transform "c_limit,w_1600/q_auto" --format webp --suffix -web
```

Bulk changes and deletes are a dry run until you add `--yes`. The HTTP API is documented in [api.md](./skills/alt-cld/references/api.md).

## Contributing

Bug reports, ideas and pull requests are welcome, including ones written with an agent. Start with [CONTRIBUTING.md](./CONTRIBUTING.md); agents should read [AGENTS.md](./AGENTS.md).

Questions go in [Discussions](https://github.com/siedner/alt-cld/discussions), bugs in [Issues](https://github.com/siedner/alt-cld/issues), and security reports through a [private advisory](https://github.com/siedner/alt-cld/security/advisories/new).

## The small print

`alt.cld` is an independent project. It is not affiliated with, endorsed by or sponsored by Cloudinary Ltd., and "Cloudinary" is their trademark. It only calls documented Cloudinary APIs with your own credentials.

It is provided as is, without warranty, under the MIT license. Deleting and overwriting files here deletes and overwrites them in Cloudinary, so turn on Cloudinary's backups for anything you can't lose.

Managing several accounts is meant for separate environments, brands and clients. Opening several free accounts to get around plan limits breaks Cloudinary's [Acceptable Use Policy](https://cloudinary.com/trust/aup), and you're responsible for following their [terms](https://cloudinary.com/tos).

The accounts and usage figures in the screenshots are made up. The photos are real, by [these photographers](./docs/photo-credits.md) on Unsplash.

[MIT licensed](./LICENSE).
