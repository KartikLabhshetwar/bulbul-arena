FROM oven/bun:1

WORKDIR /app
COPY . .
# Public single-origin build: serverUrl() falls back to same-origin when the page is not opened on localhost.
RUN bun install --frozen-lockfile \
  && printf 'VITE_SERVER_URL=http://localhost:3000\n' > apps/web/.env \
  && bun run --filter web build \
  && bun run --filter server build \
  && cp apps/server/.env.example apps/server/.env

EXPOSE 3000
WORKDIR /app/apps/server
ENV PORT=3000
CMD ["bun", "dist/index.mjs"]
