# Stage 1: Build Vite frontend & compile production assets
FROM node:20-alpine AS builder
WORKDIR /app

# Native build deps for sqlite3 compilation if prebuilt binary unavailable
RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Minimal production runtime
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5001
ENV KONENEKOH_DB_PATH=/app/data/konenekoh.db
ENV KONENEKOH_BACKUPS_DIR=/app/data/backups
ENV KONENEKOH_UPLOADS_DIR=/app/data/uploads

RUN apk add --no-cache python3 make g++ && \
    mkdir -p /app/data/backups /app/data/uploads && \
    chown -R node:node /app

COPY package*.json ./
RUN npm ci --omit=dev && \
    apk del python3 make g++ && \
    npm cache clean --force

COPY --chown=node:node server ./server
COPY --from=builder --chown=node:node /app/dist ./dist

USER node
EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5001/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
