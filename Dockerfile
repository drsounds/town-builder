# syntax=docker/dockerfile:1

# Town Builder container image. The app is static: Vite builds dist/, and
# serve.mjs serves it under Bun.
#
# Targets:
#   runtime (default)  production image, `docker compose up app`
#   dev                Vite dev server with hot reload, `docker compose up dev`

ARG NODE_VERSION=22
ARG BUN_VERSION=1

FROM --platform=$BUILDPLATFORM oven/bun:${BUN_VERSION}-slim AS bun

# ---- dependencies -------------------------------------------------------
# Bun installs packages and runs scripts, Vite itself runs on Node (as in CI).
# Built on the builder's own platform: the output is platform-independent.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-bookworm-slim AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

# ---- dev server (hot reload) --------------------------------------------
FROM deps AS dev
ENV NODE_ENV=development
EXPOSE 8080
CMD ["bun", "run", "dev", "--host", "0.0.0.0", "--port", "8080"]

# ---- build --------------------------------------------------------------
FROM deps AS build
ARG VITE_BUILD_NUMBER=""
ARG VITE_COMMIT_HASH=""
ENV VITE_BUILD_NUMBER=${VITE_BUILD_NUMBER}
ENV VITE_COMMIT_HASH=${VITE_COMMIT_HASH}
COPY . .
RUN bun run build

# ---- runtime ------------------------------------------------------------
FROM oven/bun:${BUN_VERSION}-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
COPY --from=build --chown=bun:bun /app/dist ./dist
COPY --chown=bun:bun serve.mjs ./
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["bun", "serve.mjs"]
