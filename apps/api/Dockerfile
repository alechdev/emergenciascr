FROM oven/bun:1.4.5-alpine AS manifests

WORKDIR /src

COPY . .

# bun only accepts the monorepo lockfile with every workspace manifest present. Copying just
# the manifests keeps the install layers cached until a manifest or bun.lock changes.
RUN mkdir /manifests \
  && cp package.json bun.lock /manifests/ \
  && find apps packages -mindepth 2 -maxdepth 2 -name package.json -exec cp --parents {} /manifests/ \;

FROM oven/bun:1.4.5-alpine AS deps

WORKDIR /app

COPY --from=manifests /manifests ./

RUN bun install --frozen-lockfile --production --ignore-scripts --filter @emergenciascr/api

FROM oven/bun:1.4.5-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

# The isolated linker uses relative symlinks, so the store and each workspace's node_modules
# must keep their paths. The workspace sources are copied before the app sources for the same
# reason: only their package directories, never over an installed node_modules tree.
COPY --from=deps /app/package.json ./package.json
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/db ./packages/db
COPY --from=deps /app/packages/lib ./packages/lib
COPY --from=deps /app/apps/api ./apps/api
COPY packages/db/src ./packages/db/src
COPY packages/lib/src ./packages/lib/src
COPY apps/api/src ./apps/api/src

WORKDIR /app/apps/api

RUN DRIZZLE_POSTGRES_URL=postgresql://build:build@127.0.0.1:5432/build bun -e 'for (const name of ["@emergenciascr/db/queries/incidents", "@opentelemetry/api", "@opentelemetry/context-async-hooks", "@opentelemetry/core", "@opentelemetry/sdk-trace-base", "@opentelemetry/exporter-trace-otlp-http", "@opentelemetry/sdk-metrics", "@opentelemetry/exporter-metrics-otlp-http", "@opentelemetry/resources", "@opentelemetry/semantic-conventions/incubating", "zod"]) await import(name); console.log("api deps ok")' \
  && test ! -e .env

USER bun

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" || exit 1

STOPSIGNAL SIGTERM

CMD ["bun", "run", "src/index.ts"]
