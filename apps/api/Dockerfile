# Build context: repository root (see docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /repo
COPY packages/shared ./packages/shared
RUN cd packages/shared && npm install --no-audit --no-fund && npm run build
COPY packages/database ./packages/database
RUN cd packages/database && npm ci --no-audit --no-fund && npm run generate
COPY apps/api ./apps/api
RUN cd apps/api && npm ci --no-audit --no-fund && npm run build
FROM build AS production-dependencies
RUN cd apps/api && npm prune --omit=dev
FROM node:22-alpine
ENV NODE_ENV=production PORT=4100
WORKDIR /repo/apps/api
COPY --from=build /repo/packages/shared /repo/packages/shared
COPY --from=build /repo/packages/database /repo/packages/database
COPY --from=production-dependencies /repo/apps/api /repo/apps/api
EXPOSE 4100
# wget (busybox) is used by the compose healthcheck
CMD ["node", "dist/index.js"]
