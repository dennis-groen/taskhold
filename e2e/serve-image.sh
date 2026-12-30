#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

docker compose exec -T postgres dropdb --username taskhold --if-exists --force taskhold_e2e
docker compose exec -T postgres createdb --username taskhold taskhold_e2e
docker rm --force taskhold-e2e > /dev/null 2>&1 || true
docker build --quiet --tag taskhold:e2e . > /dev/null

exec docker run --rm --name taskhold-e2e --publish 127.0.0.1:3100:3000 \
  --add-host host.docker.internal:host-gateway \
  --env DATABASE_URL=postgres://taskhold:taskhold@host.docker.internal:5432/taskhold_e2e \
  --env BETTER_AUTH_URL=http://localhost:3100 \
  --env BETTER_AUTH_SECRET="$(openssl rand -hex 32)" \
  --env DATA_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  --env GOOGLE_CLIENT_ID=unused \
  --env GOOGLE_CLIENT_SECRET=unused \
  --env DEMO_MODE=true \
  --env LOG_LEVEL=warn \
  taskhold:e2e
