FROM node:22-bookworm-slim

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Manifests do monorepo (somente shared + api para imagem enxuta no plano gratuito)
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN npm install --workspace=@psicolaria/shared --workspace=@psicolaria/api --include-workspace-root --legacy-peer-deps

# Código-fonte de shared e api
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm --workspace=@psicolaria/shared run build \
  && npm --workspace=@psicolaria/api run prisma:generate \
  && npm --workspace=@psicolaria/api run build

ENV NODE_ENV=production
EXPOSE 3333

CMD ["node", "apps/api/docker-entrypoint.mjs"]
