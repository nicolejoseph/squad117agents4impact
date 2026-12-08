# Stage 1: Install full dependencies and build client SPA + TypeScript server
FROM node:22-alpine AS builder
WORKDIR /app

ENV npm_config_update_notifier=false

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY index.html tsconfig.json tsconfig.server.json vite.config.ts ./
COPY src ./src
COPY server ./server
RUN npm run build

# Stage 2: Install production-only dependencies in an isolated cached layer
FROM node:22-alpine AS prod-deps
WORKDIR /app

ENV npm_config_update_notifier=false

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

# Stage 3: Minimal non-root production runtime for Cloud Run
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./package.json
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/dist-server ./dist-server

USER node
EXPOSE 8080

CMD ["node", "dist-server/server/index.js"]
