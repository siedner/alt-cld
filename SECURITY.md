# Security Policy

Because `alt.cld` stores and uses Cloudinary API credentials (`api_key` and `api_secret`), security is a top priority.

## Supported Deployment Models

- **Local loopback (`127.0.0.1`):** Protected against DNS rebinding (`Host` validation) and cross-origin browser mutations (`Origin` validation).
- **Anything reachable from a network:** `ALTCLD_AUTH_PASSWORD` is mandatory. Without it the API answers `503` on Vercel, whenever `LISTEN_HOST` (or `ALTCLD_BIND_HOST` in Docker Compose) is not a loopback address, and when `ALTCLD_REQUIRE_AUTH=true`. Also set `ALTCLD_ENCRYPTION_KEY` to encrypt stored `api_secret` values at rest with AES-256-GCM.
- **Plain `docker run -p`:** publishes on every interface, so it needs a password too. The Compose file binds to `127.0.0.1` by default and does not.
- Set `ALTCLD_DISABLE_CREDENTIAL_REVEAL=true` on shared instances if you want to disable `GET /api/cloud-profiles/:id/credentials`.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Instead, report them privately using GitHub Security Advisories (`Security` → `Advisories` → `Report a vulnerability` on this repository).

Please include:
- A clear description of the issue and potential impact.
- Steps to reproduce or a minimal proof of concept.
- Any suggested fix or mitigation.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
