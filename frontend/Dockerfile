# syntax=docker/dockerfile:1
# Next em modo standalone para o deploy (docs/DEPLOY.md). Encaminha /backend para a API na rede interna.
FROM node:22.23.5-bookworm-slim AS deps
RUN npm install -g pnpm@11.10.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Valores fixados no build: o navegador chama /backend e o Next repassa para API_INTERNA_URL.
ARG NEXT_PUBLIC_API_URL=/backend
ARG API_INTERNA_URL=http://api:8000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL API_INTERNA_URL=$API_INTERNA_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22.23.5-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
