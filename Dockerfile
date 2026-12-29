# One image for the whole app: the API, which also serves the web app's build, so both share
# one origin. Migrations run on start. Build with: docker build -t taskhold .

# The exact version in .node-version, pinned by digest so a moved tag can't change what ships.
# Both FROM lines must match .node-version (test/repo-invariants.test.ts checks it). Dependabot
# proposes the next image (.github/dependabot.yml); bump .node-version in the same PR.
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS base
WORKDIR /repo
# Node 26 no longer ships Corepack; install the pnpm version package.json's packageManager pins
# ("pnpm@x.y.z"), read from the file so it is only written down once
COPY package.json ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"

FROM base AS build
# Dependencies first, so editing source doesn't redo the install
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
ARG VITE_SENTRY_DSN=""
ARG VITE_SENTRY_ENVIRONMENT=""
ARG VITE_SENTRY_RELEASE=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_SENTRY_ENVIRONMENT=$VITE_SENTRY_ENVIRONMENT \
    VITE_SENTRY_RELEASE=$VITE_SENTRY_RELEASE
# Uploads web source maps when the build gets the SENTRY_AUTH_TOKEN secret
# (docker build --secret id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN). A secret, not a build
# argument: build arguments can be recorded with the image, and the image is published.
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/SENTRY_AUTH_TOKEN 2>/dev/null || true)" pnpm build
# The API as apps/api/package.json's "files" list it: its bundle (dist), which needs no
# node_modules, and its migrations (drizzle). test/api-bundle.test.ts keeps it small.
RUN pnpm --filter @taskhold/api deploy --prod --legacy /deploy

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_ROOT=/app/web \
    NODE_COMPILE_CACHE=/app/.compile-cache
WORKDIR /app
COPY --from=build /deploy ./
COPY --from=build /repo/apps/web/dist ./web
# V8's compiled code for the API, made once here instead of at every start (about 30 ms of it).
# Without DATABASE_URL each file stops at its settings check, after it's been compiled; one that
# didn't would start the API, so that fails the build.
RUN node --input-type=module -e "for (const file of ['./dist/db/migrate.js', './dist/index.js']) await import(file).then(() => process.exit(1), () => {})"
# Which commit this is, for /api/health. Last, since it changes with every build.
ARG APP_COMMIT=""
ENV APP_COMMIT=$APP_COMMIT
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -q --spider http://127.0.0.1:3000/api/health || exit 1
# Migrate, then replace the shell with the API so it receives SIGTERM directly
CMD ["sh", "-c", "node --enable-source-maps dist/db/migrate.js && exec node --enable-source-maps dist/index.js"]
