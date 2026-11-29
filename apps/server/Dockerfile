FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY apps/server/package.json ./apps/server/
RUN npm install --workspace=apps/server

COPY apps/server ./apps/server
RUN npm run build --workspace=apps/server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY apps/server/package.json ./apps/server/
RUN npm install --omit=dev --workspace=apps/server

COPY --from=builder /app/apps/server/dist ./apps/server/dist

EXPOSE 4000
CMD ["node", "apps/server/dist/index.js"]
