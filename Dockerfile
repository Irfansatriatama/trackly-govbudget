# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim AS builder
WORKDIR /app

# Prisma + some native deps expect OpenSSL present
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# ---- Install backend deps (use backend lockfile) ----
COPY backend/package.json backend/package-lock.json ./backend/
RUN npm install --prefix backend

# ---- Install frontend deps (use frontend lockfile) ----
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm install --prefix frontend --include=optional --legacy-peer-deps

# Copy sources (without node_modules due to .dockerignore)
COPY backend ./backend
COPY frontend ./frontend

# Build
RUN npm run prisma:generate --prefix backend
RUN npm run build --prefix backend
RUN npm run build --prefix frontend


FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy node_modules from builder (then prune dev deps)
COPY --from=builder /app/backend/node_modules ./backend/node_modules
COPY --from=builder /app/frontend/node_modules ./frontend/node_modules

# Copy built outputs
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/prisma ./backend/prisma
# backend/uploads di .dockerignore (volume di runtime); tetap buat folder default
RUN mkdir -p backend/uploads

COPY --from=builder /app/frontend/.next ./frontend/.next
COPY --from=builder /app/frontend/public ./frontend/public
COPY --from=builder /app/frontend/next.config.ts ./frontend/next.config.ts

# Prune dev deps (keep runtime small-ish)
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm prune --prefix backend --omit=dev && npm prune --prefix frontend --omit=dev --legacy-peer-deps

# Start script
COPY docker/start.mjs ./docker/start.mjs

EXPOSE 3000 3001
CMD ["node", "docker/start.mjs"]
