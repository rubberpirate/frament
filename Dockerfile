# syntax=docker/dockerfile:1
FROM oven/bun:1.4.5 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/harness/package.json packages/harness/package.json
COPY packages/capabilities/package.json packages/capabilities/package.json
RUN bun install --frozen-lockfile
COPY . .
# Next build validates env; dummy values are replaced at runtime by Compose.
# The web package script reads .env, which is not in the image, so call Next directly.
ENV NODE_ENV=production \
    APP_URL=http://localhost:3000 \
    DATABASE_URL=postgres://app:app@postgres:5432/app \
    BETTER_AUTH_SECRET=dev-only-change-me-0000000000000000 \
    SECRETS_MASTER_KEY=ZGV2LW9ubHktbWFzdGVyLWtleS0zMi1ieXRlcyEhISE=
RUN cd apps/web && bun node_modules/next/dist/bin/next build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=oven/bun:1.4.5 /usr/local/bin/bun /usr/local/bin/bun
COPY --from=build /app /app
ENV NODE_ENV=production
EXPOSE 3000
WORKDIR /app/apps/web
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
