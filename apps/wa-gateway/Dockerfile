FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/wa-gateway/package.json apps/wa-gateway/
RUN pnpm install --frozen-lockfile --filter @shopsathi/wa-gateway...
COPY packages/shared packages/shared
COPY apps/wa-gateway apps/wa-gateway
RUN pnpm --filter @shopsathi/wa-gateway build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/apps/wa-gateway/package.json ./apps/wa-gateway/
COPY --from=builder /app/apps/wa-gateway/dist ./apps/wa-gateway/dist
COPY --from=builder /app/apps/wa-gateway/node_modules ./apps/wa-gateway/node_modules
USER node
CMD ["node", "apps/wa-gateway/dist/index.js"]

