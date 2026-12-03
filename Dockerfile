# One image for the whole app: the API, which also serves the web app's build, so both share
# one origin. Migrations run on start. Build with: docker build -t taskhold .

# The exact version in .node-version, pinned by digest so a moved tag can't change what ships.
# Both FROM lines must match .node-version (test/repo-invariants.test.ts checks it). Dependabot
# proposes the next image (.github/dependabot.yml); bump .node-version in the same PR.
FROM node:26.14.0-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS base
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
# Build-stage only (never ENV, never copied to the final image): uploads web source maps when set
ARG SENTRY_AUTH_TOKEN=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_SENTRY_ENVIRONMENT=$VITE_SENTRY_ENVIRONMENT \
    VITE_SENTRY_RELEASE=$VITE_SENTRY_RELEASE
RUN SENTRY_AUTH_TOKEN="$SENTRY_AUTH_TOKEN" pnpm build
# The API with only its production dependencies, ready to copy into the final image
RUN pnpm --filter @taskhold/api deploy --prod --legacy /deploy

FROM node:26.14.0-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_ROOT=/app/web
WORKDIR /app
COPY --from=build /deploy/package.json ./
COPY --from=build /deploy/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/drizzle ./drizzle
COPY --from=build /repo/apps/web/dist ./web
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -q --spider http://127.0.0.1:3000/api/health || exit 1
# Migrate, then replace the shell with the API so it receives SIGTERM directly
CMD ["sh", "-c", "node dist/db/migrate.js && exec node --enable-source-maps --import ./dist/instrument.js dist/index.js"]
