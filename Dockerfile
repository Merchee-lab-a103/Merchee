FROM oven/bun:1.3.14-debian AS base
WORKDIR /app

FROM base AS dependencies

COPY package.json bun.lock* ./

RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --no-save --frozen-lockfile

FROM base AS builder

COPY --from=dependencies /app/node_modules ./node_modules

COPY . .

ENV DATABASE_URL="postgresql://user:password@localhost:5432/merchee?schema=public"
RUN bun run prisma:generate

RUN bun run build

FROM base AS runner
WORKDIR /app

RUN apt update -y && \
    apt install -y openssl && \
    rm -rf /var/lib/apt/lists/*

ENV HOSTNAME="0.0.0.0"
ENV PORT=3000
ENV NODE_ENV=production

COPY --from=builder --chown=bun:bun /app/public ./public

RUN mkdir .next
RUN chown bun:bun .next

COPY --from=builder --chown=bun:bun /app/prisma ./prisma
COPY --from=builder --chown=bun:bun /app/prisma7.config.ts ./prisma7.config.ts
COPY --from=builder --chown=bun:bun /app/.next/standalone ./
COPY --from=builder --chown=bun:bun /app/.next/static ./.next/static

USER bun

EXPOSE ${PORT}

CMD ["bun", "server.js"]
