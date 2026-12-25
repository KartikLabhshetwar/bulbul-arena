FROM oven/bun:1

WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile \
  && bun run --filter web build \
  && bun run --filter server build \
  && cp apps/server/.env.example apps/server/.env

EXPOSE 3000
WORKDIR /app/apps/server
ENV PORT=3000
CMD ["bun", "dist/index.mjs"]
