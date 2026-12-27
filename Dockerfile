# Tanca — image de production. Aucune dépendance native (SQLite est intégré
# à Node via node:sqlite) : l'image se construit aussi bien en amd64 (Render)
# qu'en arm64 (C3PO) sans compilation.
FROM node:24-alpine AS build
WORKDIR /app
# Le numéro de version affiché se lit dans l'historique (scripts/version.mjs).
RUN apk add --no-cache git
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIRECTORY=/data
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "dist/server/index.js"]
