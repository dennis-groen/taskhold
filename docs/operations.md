# Running taskhold

Deploying the Docker image, and what the server does about security headers, limits and logging. [features.md](features.md) describes the app itself.

## Deploying

The root `Dockerfile` builds one image for the whole app. The API serves the web app's build next to `/api` (`apps/api/src/server.ts`), so both share one origin, which the same-origin check, the session cookie and the CSP rely on.

- **On start**, the container applies pending migrations (`dist/db/migrate.js`), then starts the API on port 3000 with `NODE_ENV=production`. It runs as the unprivileged `node` user, and its health check calls `/api/health`, which also reports the commit the image was built from (`null` outside CI's images).
- **The API is bundled:** `pnpm build` in `apps/api` makes `dist/index.js` (the server) and `dist/db/migrate.js` with rolldown (`apps/api/rolldown.config.ts`), each one file with every package in it, so the image has no `node_modules`. That's why all of `apps/api`'s packages are `devDependencies`: `dependencies` would be installed beside the bundle. pino-pretty stays out (production logs are JSON). Sentry is instrumented at build time, and `apps/api/src/instrument.ts` lists the integrations it uses, so the rest aren't bundled. The source maps cover the app's own code only, so a stack frame in a package points at the bundle: the whole map would add about 80 ms to every start. The image also keeps V8's compiled code for both files (`NODE_COMPILE_CACHE`), which saves about 30 ms a start. `test/api-bundle.test.ts` deploys the bundle as the image does and fails if it's over 15 MB, if a package is installed beside it, or if Sentry stops hearing about a route's error.
- **Caching:** files under `/assets/` have content hashes in their names and are cached for a year; everything else, including `index.html`, is revalidated on every visit. Every app route returns `index.html`, a missing asset is a 404, and unknown `/api/*` paths get a JSON 404.
- **Compression:** the web build ends by writing a Brotli copy (`.br`) next to each script and stylesheet in `/assets/` (`apps/web/compress-assets.ts`), and the API sends it to browsers that take Brotli. Everything else leaves the API uncompressed, for the reverse proxy to compress: HTML, `sw.js`, API responses, and assets for browsers without Brotli. Traefik's compress middleware passes on what is already compressed; on its own it picks gzip for browsers that take both.
  - **Checking it on a deployed app:** take a script's path from the page's source and run `curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip, deflate, br, zstd' https://<your-domain>/assets/<name>.js`. It should show `content-encoding: br`. A CDN (e.g. Cloudflare) may keep serving a gzip copy it cached earlier under the same name, so check a file whose name is new in this deploy.
- **Page headers:** the pages are sent with `frame-ancestors 'none'` and `X-Frame-Options: DENY`, which the `<meta>` policy can't set.
- **Environment:** the image needs the same variables as `apps/api/.env.example`:
  - `DATABASE_URL`;
  - `BETTER_AUTH_URL`, the public `https://` origin;
  - `BETTER_AUTH_SECRET`, which also encrypts the Google tokens Better Auth stores;
  - `DATA_ENCRYPTION_KEY`, 32 random bytes in base64 (`openssl rand -base64 32`), which seals House info in the database (see [Encryption at rest](#encryption-at-rest));
  - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`;
  - `TRUSTED_PROXIES`, the reverse proxy's addresses;
  - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` for chore reminders (optional: without them reminders are off), and `VAPID_SUBJECT`, the contact push services see (optional: defaults to `BETTER_AUTH_URL`);
  - `DEMO_MODE=true` to offer the demo on the sign-in page (optional: off by default);
  - `LOG_LEVEL`, `LOG_FORMAT` and `LOG_SAMPLE_RATE` (optional, see [Logging](#logging)).

  `.dockerignore` keeps `.env` files out of the image.

- **Google:** in Google Cloud Console, add `https://<domain>/api/auth/callback/google` as an authorized redirect URI and `https://<domain>` as a JavaScript origin.

To try the image locally:

```bash
docker build -t taskhold .
```

**Self-hosting with Coolify (or any Docker host behind a reverse proxy):**

- **Application:** a Dockerfile application building `main` with `Dockerfile.prebuilt`, with "Include source commit in build" on, on port `3000`, with a health check against `GET /api/health`. (`compose.yaml` is only for the local dev database.)
- **Where the image comes from:** Coolify doesn't build the app. On `main`, CI's image job builds the root `Dockerfile`, runs the browser test against the image, and the publish job pushes it to GHCR as `ghcr.io/dennis-groen/taskhold:sha-<commit>`. Only that job, which runs on `main` alone, can write the package: a pull request's run builds the image with read-only permissions, so a branch that isn't merged can't replace an image production deploys. `Dockerfile.prebuilt` only pulls the image for the commit Coolify deploys (`SOURCE_COMMIT`), so a deploy takes seconds and production runs exactly the image CI tested. Redeploying an older commit in Coolify pulls that commit's image, so rollbacks work as before. A commit whose image CI never pushed fails to deploy, and the running container stays up.
- **Registry access:** the `taskhold` package on GHCR is public, so the server pulls it without logging in. (Or keep it private and run `docker login ghcr.io` on the Coolify server with a token that has `read:packages`.)
- **Building on the server instead:** point Coolify at the root `Dockerfile` (it then needs `VITE_SENTRY_DSN` as a build variable, and `SENTRY_AUTH_TOKEN` as a build secret: the `Dockerfile` reads the token only from `--secret id=SENTRY_AUTH_TOKEN`, never from a build argument). It works, but builds the whole app on every deploy.
- **CI-gated deploys:** `.github/workflows/ci.yml` includes a `deploy` job that runs after the checks, tests, browser checks and Docker build pass on `main` (skipping stale commits if `main` has moved on). It triggers a Coolify deploy webhook and polls until the deployment finishes, using two repository secrets (`COOLIFY_WEBHOOK` and `COOLIFY_TOKEN`). Then it asks the live site's `/api/health` for up to two minutes, until it reports the commit just deployed, and fails if it doesn't. Nothing is rolled back: redeploy an older commit in Coolify if the site is broken. The image carries its commit as `APP_COMMIT`, set when CI builds it; don't set that variable in Coolify, where it would hide which image runs.
- **Sentry in the web app:** the image is built in CI, so the web build's Sentry settings come from the repository variables `VITE_SENTRY_DSN` (a secret of that name works too) and `VITE_SENTRY_ENVIRONMENT` and the secret `SENTRY_AUTH_TOKEN` (source map upload). The release is the commit. All are optional. The app loads Sentry after the first paint (or at the first error, and errors before then are sent once it arrives), and records a replay for 10% of sessions: only those load Replay, so a session that isn't sampled has no replay of its errors either (`apps/web/src/instrument.ts`).
- **Database:** PostgreSQL 18 on an internal/private network, pointed to by `DATABASE_URL`.
- **Domains:** serve from the single `https://<your-domain>` origin configured in `BETTER_AUTH_URL` (redirect `www` to it and remove any temporary platform hostnames). Requests on any other host fail the same-origin check with 403 and break OAuth callbacks.
- **Variables:** set environment variables as runtime-only (the image is built in CI and needs none of them).
- **Reverse proxies & client IPs:** if requests pass through a CDN (e.g. Cloudflare) and an internal reverse proxy (e.g. Traefik), list your proxy network CIDR(s) and CDN IP ranges in `TRUSTED_PROXIES`:
  - Traefik replaces `X-Forwarded-For` with the edge server it saw, so `apps/api/src/lib/connection.ts` puts Cloudflare's `CF-Connecting-IP` ahead of the forwarded chain when `TRUSTED_PROXIES` is set.
  - A forged `CF-Connecting-IP` sent directly to the server is ignored: the proxy records the sender's real IP as the hop, which isn't trusted, so IP extraction stops there.

## Production settings

- `pnpm --filter @taskhold/api start` runs with `NODE_ENV=production`, set in the script itself, so `.env` can't override it. The Docker image sets it too.
- **Sentry** gets no request bodies, cookies, query strings, database values or invite codes from the API (`apps/api/src/instrument.ts`).
- **Database timeouts** (`apps/api/src/db/db.ts`):
  - waiting for a connection gives up after 5 seconds;
  - Postgres cancels any statement after 10 seconds, including one waiting on a row lock;
  - Postgres ends a session that sits in an open transaction for 10 seconds.

  Every query the app runs takes milliseconds, so these only stop something stuck from holding one of the pool's 10 connections forever.

- **Database connections** (also `db.ts`): idle connections stay open, so opening the app after a quiet spell doesn't wait for new ones. Each API process therefore keeps up to 10 Postgres connections (a few MB each) once it has needed them. TCP keepalive probes a connection that has been silent for a second, so one that was dropped without a word is replaced after about 11 seconds; a query sent on it before then can hang for over a minute. The one connection that listens for live changes (`live-changes.ts`) uses the same five-second connection timeout and keepalive, and tries again two seconds after it fails. When Postgres restarts, expect up to 10 "Idle database connection failed" lines: the pool opens new connections by itself.

## Encryption at rest

Values the app has to show back can't be hashed. A few of them would still do harm in a leaked database dump or backup, so they're stored encrypted:

- **House info:** each entry's fields (Wi-Fi passwords, door and alarm codes, contacts, notes) are sealed with AES-256-GCM under `DATA_ENCRYPTION_KEY` (`apps/api/src/lib/encryption.ts`). Each value is bound to its household and entry id, so a sealed value copied to another row won't open. Kind, sensitivity and dates stay readable.
- **Google tokens:** Better Auth encrypts the access, refresh and ID tokens it stores, using `BETTER_AUTH_SECRET`. Tokens saved before that was switched on stay readable until the next sign-in replaces them.

This protects against a copy of the database: a dump, a backup, a replica, a read-only SQL injection. It doesn't protect against a compromised API server, which holds the keys, or against the copy kept on members' phones ([ADR 0003](adr/0003-house-info-is-kept-offline.md)). So:

- Keep `DATA_ENCRYPTION_KEY` out of database backups, and back it up somewhere else. Without it, House info can't be read.
- Don't change it. There's no rotation yet: a sealed value names the key it was sealed with, and the API refuses to open one sealed with another key. Changing `BETTER_AUTH_SECRET` likewise signs everyone out, and makes the stored Google tokens unreadable.

## Request limits

Request bodies over 64 KB get 413 before any handler reads them (`bodyLimit` in `apps/api/src/app.ts`).

## Security headers

- **Web app:** `apps/web/content-security-policy.ts` is a Vite plugin that adds a Content Security Policy to the built `index.html` as a `<meta>` tag.
  - **Scripts:** only the app's own files run, plus inline scripts allowed by their SHA-256 hash, today the theme script and the import map. The policy is written last, from the finished HTML, because Vite adds the import map after every `transformIndexHtml` hook. A map the policy blocks leaves a blank page, so `test/bundle-size.test.ts` checks every inline script's hash is in it.
  - **Images:** only from the app itself, `data:` URLs and Google's profile-picture host (`*.googleusercontent.com`).
  - **Everything else:** data requests go only to the app's own origin, and plugins and `<base>` tags are blocked.
  - **Development:** the dev server has no policy, because Vite's hot reloading uses inline scripts. Use `pnpm --filter @taskhold/web exec vite preview` to try the production build with the policy; it proxies `/api` to port 3000 like the dev server.
- **Not covered by a `<meta>` tag:** it can't stop other sites from framing the app (`frame-ancestors`). The production server sends that as a header instead (see [Deploying](#deploying)).
- **API responses** get Hono's `secureHeaders`: a policy of `default-src 'none'; frame-ancestors 'none'` (they're JSON or redirects, never pages), plus `X-Frame-Options: DENY`, `nosniff` and the usual set. HSTS applies to the app's host only (no `includeSubDomains`), so it doesn't affect other subdomains of the production domain.

## Logging

The API logs with [pino](https://getpino.io) and writes **one wide event per request** (a "canonical log line"). Each event is a single line that holds everything known about the request once its response is ready, so one query answers questions that would otherwise mean joining many lines:

```json
{
  "level": "warn",
  "time": "2026-11-01T13:10:54.376Z",
  "service": "taskhold-api",
  "request_id": "fc724202-…",
  "outcome": "client_error",
  "http": {
    "method": "GET",
    "route": "/api/households/invites/:code",
    "path": "/api/households/invites/[redacted]",
    "status_code": 404,
    "duration_ms": 8.4
  },
  "client": { "address": "::1", "user_agent": "…" },
  "user": { "id": "…" },
  "invite": { "recent_failed_attempts": 0, "matched": false },
  "db": { "queries": 7 },
  "error": { "type": "AppError", "kind": "not_found", "code": "INVITE_NOT_FOUND", "message": "…" },
  "msg": "GET /api/households/invites/[redacted] 404 8.4ms"
}
```

- **How an event is built:** `lib/request-logger.ts` starts an event for each request and writes it when the response is ready. Code anywhere in the request adds fields with `annotate(group, fields)` from `lib/wide-event.ts`; services add the user, household, invite and shopping details. The error handler records the error, and Better Auth's own messages go into `auth.logs`.
- **Levels:** 5xx is `error`, 4xx is `warn`, everything else `info`. `/api/health` is logged at `debug`.
- **Request ids:** every response has an `X-Request-Id` header. An incoming `X-Request-Id` (from a proxy, say) is reused. Lines written during a request with `logger` directly also carry its `request_id`.
- **Sampling:** with `LOG_SAMPLE_RATE` below 1, only that share of fast, successful requests is kept. Errors, slow requests (over 1 s) and requests where Better Auth warned are always kept. Kept sampled events carry `sample_rate`, so counts can be weighted back up.
- **What is never logged:**
  - query strings (on `/api/auth` they carry OAuth codes and state);
  - invite codes in paths (shown as `[redacted]`);
  - request and response bodies, headers other than the user agent, and SQL parameters;
  - Postgres `detail` messages, which quote the conflicting values.
- **Outside requests:** startup, shutdown, a failing idle database connection, and uncaught exceptions are logged on lines of their own. Uncaught exceptions and unhandled rejections are logged as `fatal` and exit the process, so a supervisor can restart it.

| Variable          | Default                                   |                                                                                                      |
| ----------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `LOG_LEVEL`       | `info`                                    | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`                                       |
| `LOG_FORMAT`      | `pretty` in development, `json` otherwise | JSON for log collectors, pretty for a terminal (not in production: the image leaves pino-pretty out) |
| `LOG_SAMPLE_RATE` | `1`                                       | Share of fast, successful requests to keep                                                           |
