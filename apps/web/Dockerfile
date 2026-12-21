# Build context: repository root (see docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /repo/apps/web
ARG NEXT_PUBLIC_API_URL=http://localhost:4100/api/v1
ARG NEXT_PUBLIC_PRIVATE_EVALUATOR=false
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_PRIVATE_EVALUATOR=$NEXT_PUBLIC_PRIVATE_EVALUATOR NEXT_TELEMETRY_DISABLED=1
COPY apps/web/package.json apps/web/package-lock.json* ./
RUN npm ci --no-audit --no-fund
COPY apps/web ./
RUN npm run build
FROM node:22-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo/apps/web
COPY --from=build /repo/apps/web ./
EXPOSE 3100
CMD ["npm", "run", "start"]
