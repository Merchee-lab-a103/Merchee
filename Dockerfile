FROM oven/bun:1.3.14-debian AS base
WORKDIR /app

FROM base AS runtime
RUN apt-get update && \
    apt-get install -y --no-install-recommends openssl && \
    rm -rf /var/lib/apt/lists/*

FROM base AS dependencies

COPY package.json bun.lock* ./

RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --no-save --frozen-lockfile

FROM runtime AS migrator
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json prisma7.config.ts ./
COPY prisma ./prisma
USER bun
CMD ["bunx", "--no-install", "--bun", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"]

FROM base AS builder

COPY --from=dependencies /app/node_modules ./node_modules

COPY . .

ENV DATABASE_URL="postgresql://user:password@localhost:5432/merchee?schema=public"
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
RUN bunx --no-install --bun prisma generate --config prisma7.config.ts

RUN bun run build
RUN bun build --target=bun --outfile=/app/close-expired-pos.js ./scripts/close-expired-pos.ts
RUN bun build --target=bun --outfile=/app/import-payment-proofs.js ./scripts/import-payment-proofs.ts
RUN bun build --target=bun --external @prisma/client --outfile=/app/seed-demo.js ./scripts/seed-demo.ts

FROM runtime AS runner

ENV HOSTNAME="0.0.0.0"
ENV PORT=3000
ENV NODE_ENV=production

COPY --from=builder --chown=bun:bun /app/public ./public

RUN mkdir .next
RUN chown bun:bun .next

COPY --from=builder --chown=bun:bun /app/.next/standalone ./
COPY --from=builder --chown=bun:bun /app/.next/static ./.next/static
COPY --from=builder --chown=bun:bun /app/close-expired-pos.js ./
COPY --from=builder --chown=bun:bun /app/import-payment-proofs.js ./
COPY --from=builder --chown=bun:bun /app/seed-demo.js ./
COPY --from=builder --chown=bun:bun /app/scripts/products.csv /app/scripts/orders.csv /app/scripts/divisions.csv ./scripts/

USER bun

EXPOSE ${PORT}

CMD ["bun", "server.js"]
