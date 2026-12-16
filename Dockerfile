# AuraOrbit API → a container for Google Cloud Run.
# Built from the REPO ROOT (it's a pnpm monorepo). The web app is hosted separately (Firebase Hosting).

# ── 1) build ─────────────────────────────────────────────────────────────────
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate

# install dependencies first (cached unless package files change)
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter api...

# compile TypeScript → dist/
COPY apps/api apps/api
RUN pnpm --filter api build

# a small folder with ONLY the API's production dependencies
RUN pnpm --filter api deploy --prod --legacy /out

# ── 2) run ───────────────────────────────────────────────────────────────────
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /repo/apps/api/dist ./dist
USER node
# Cloud Run sends traffic to $PORT (8080)
EXPOSE 8080
CMD ["node", "dist/main"]
