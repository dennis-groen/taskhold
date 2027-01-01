FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS base
WORKDIR /repo
# https://nodejs.org/download/release/v25.8.0/docs/api/corepack.html
COPY package.json ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/mobile/package.json apps/mobile/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile --filter '!@taskhold/mobile'
COPY . .
ARG VITE_SENTRY_DSN=""
ARG VITE_SENTRY_ENVIRONMENT=""
ARG VITE_SENTRY_RELEASE=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_SENTRY_ENVIRONMENT=$VITE_SENTRY_ENVIRONMENT \
    VITE_SENTRY_RELEASE=$VITE_SENTRY_RELEASE
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/SENTRY_AUTH_TOKEN 2>/dev/null || true)" pnpm build
RUN pnpm --filter @taskhold/api deploy --prod --legacy /deploy

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_ROOT=/app/web \
    NODE_COMPILE_CACHE=/app/.compile-cache
WORKDIR /app
COPY --from=build /deploy ./
COPY --from=build /repo/apps/web/dist ./web
RUN node --input-type=module -e "for (const file of ['./dist/db/migrate.js', './dist/index.js']) await import(file).then(() => process.exit(1), () => {})"
ARG APP_COMMIT=""
ENV APP_COMMIT=$APP_COMMIT
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -q --spider http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "node --enable-source-maps dist/db/migrate.js && exec node --enable-source-maps dist/index.js"]
