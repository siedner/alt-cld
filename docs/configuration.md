# Configuration

Everything has a working default on your own machine. Set these as environment variables, or in `.env` for Docker Compose.

## Access and secrets

| Variable | Default | What it does |
| --- | --- | --- |
| `ALTCLD_AUTH_PASSWORD` | unset | Turns on sign-in for the UI and Bearer auth for the API. Required on Vercel and whenever the server is reachable from a network. |
| `ALTCLD_API_TOKEN` | unset | A separate Bearer token for scripts and agents. The password works as a token too. |
| `ALTCLD_ENCRYPTION_KEY` | unset | Encrypts stored Cloudinary API secrets with AES-256-GCM. Keep a copy: without it, encrypted secrets can't be read. Secrets saved before you set it stay as they were until you enter them again. |
| `ALTCLD_SESSION_SECRET` | derived from the password | Signs session cookies. Changing it signs everyone out. |
| `ALTCLD_REQUIRE_AUTH` | `false` | Refuse to serve without a password, even on loopback. Always on for Vercel. |
| `ALTCLD_TRUST_PROXY_AUTH` | `false` | Skip the password because a proxy in front already authenticates people (Cloudflare Access, Authelia). |
| `ALTCLD_TRUST_PROXY` | `false` | Trust one reverse proxy's `X-Forwarded-*` headers, so login rate limits see real client addresses. |
| `ALTCLD_DISABLE_CREDENTIAL_REVEAL` | `false` | Blocks `GET /api/cloud-profiles/:id/credentials`, which the CLI's `creds` command uses. |

## Network

| Variable | Default | What it does |
| --- | --- | --- |
| `API_PORT` or `PORT` | `4310`, or `4311` for `npm run dev:api` | Port to listen on. |
| `LISTEN_HOST` | `127.0.0.1` | Address to listen on. Anything but loopback requires a password. |
| `ALTCLD_BIND_HOST` | `127.0.0.1` | Docker Compose only: the address on your machine that the container is published on. |
| `ALTCLD_PORT` | `4310` | Docker Compose only: the port on your machine. |

## Storage

| Variable | Default | What it does |
| --- | --- | --- |
| `DATABASE_URL` | unset | A PostgreSQL connection string. When unset, an embedded PostgreSQL ([PGlite](https://pglite.dev)) is used. |
| `ALTCLD_DATA_DIR` | `~/.alt-cld/pgdata` | Where the embedded database lives. |
| `ALTCLD_POSTGRES_PASSWORD` | a local default | Docker Compose only. Set it before the first run; PostgreSQL keeps the password its volume was created with. |

Migrations run on startup in every mode.

## Pointing the CLI at another server

```bash
export ALTCLD_URL="https://your-alt-cld.vercel.app"
export ALTCLD_TOKEN="your token or password"
```
