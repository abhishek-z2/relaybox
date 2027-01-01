# build
FROM node:22-bookworm-slim AS build

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci 

COPY prisma ./prisma
COPY prisma7.config.ts tsconfig.json tsconfig.build.json ./
COPY src/ ./src

RUN DATABASE_URL="postgresql://relaybox:placeholder@localhost:5432/relaybox" npx prisma generate

RUN npm run build

# migration
FROM build AS migrate

CMD ["npx","prisma","migrate","deploy"]

# production dependecies

FROM node:22-bookworm-slim AS production-deps

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# runtime
FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production

COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./

USER node

EXPOSE 3000

CMD ["node","dist/server.js"]








