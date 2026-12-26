# Deployment — Cloudflare Containers

Live URL: **https://bulbul-arena.kartik-labhshetwar.workers.dev**
Cloudflare account: `kartik.labhshetwar@gmail.com` (Workers Paid plan).

## How it is deployed

- `wrangler.jsonc` (repo root) declares one Container (`BulbulArenaContainer`, `durable_object` scheduling policy, image built from `./Dockerfile`) and a Durable Object binding (`BULBUL_ARENA`) with SQLite storage.
- `cloudflare/src/index.ts` is the Worker entrypoint. Every request is forwarded by name to the single Container instance (`getByName("main")`), which runs the existing Bun/Hono server from the Docker image on port 3000 (UI + tRPC + clip audio on one origin).
- The Docker image builds the web app, server bundle, and bakes `local.db` + `data/clips` (216 runs = 108 prompts × 2 models, 6 P0 bug cards, votes snapshot at deploy time). `apps/server/.env` is excluded by `.dockerignore` — the real Sarvam API key is **not** in the image (harness runs locally; the web app only reads the DB).

Deploy from the repo root:

```bash
bun run deploy:cf          # = WRANGLER_HIDE_BANNER=true wrangler deploy
```

Wrangler builds the image with local Docker (`linux/amd64`), pushes to Cloudflare's registry, and deploys the Worker. Takes ~3 min. **Docker Desktop must be running.**

## Durable Object lifecycle (important)

- Containers use the `durable_object` scheduling policy. **Deploying a new image does not auto-replace a running container** — the DO code checks `container.inspect().image` against `container.images.base` and destroys/starts on mismatch (`startAndWaitForPort`). First request after deploy may take ~10-15s while it rolls.
- `setInactivityTimeout` is set to **10 minutes**. Larger values initially failed with `The maximum amount of time that a container can stay disconnected from a Durable Object is 6 hours` (possibly a stale DO instance after early deploys); 10m is the documented value and works. After 10 minutes without requests the container sleeps; next request cold-starts it (~10s).
- **Disk is ephemeral.** The SQLite image snapshot (`local.db`) always returns after a cold start, but changes made inside the container would be lost without sync. We therefore add internal endpoints on the server (`/internal/state`, gated by `x-bulbul-internal: 1`):
  - after each `POST /trpc/arena.vote`, the DO fetches `/internal/state` and saves `{ votes, mosRatings }` into DO storage;
  - when a container starts (or after DO restart), the DO POSTs that snapshot back into `/internal/state` before routing traffic.
  - Server import uses `onConflictDoNothing`, so replaying an old snapshot can never overwrite newer votes.
- `curl -H 'x-bulbul-internal: 1' https://bulbul-arena.kartik-labhshetwar.workers.dev/internal/state` shows current rows; without the header it 404s.

## Verify

```bash
U=https://bulbul-arena.kartik-labhshetwar.workers.dev
curl -s $U/health                       # ok
curl -s $U/trpc/arena.summary | head -c 200
curl -sI $U/clips/eebd71362b35.wav      # 200 audio/wav
```

Dashboard: Workers & Pages → `bulbul-arena`; Containers → `bulbul-arena-bulbularenacontainer` (state, logs, instances).

## Limits / notes

- One container instance (`main`), `lite` size; scales to zero after 10m idle.
- Container logs: `npx wrangler tail bulbul-arena --format pretty` (Worker exceptions) and Containers dashboard (process logs).
- Do not bake `apps/server/.env` into images — `.dockerignore` excludes all `.env`; the Dockerfile writes only the public `VITE_SERVER_URL=http://localhost:3000` for the web build, and `serverUrl()` falls back to same-origin in browsers.
- To redeploy after code/data changes: `bun run deploy:cf` (rebuilds web + server inside the image). New `local.db` votes/clips from local runs are only shipped if committed and included in the build context.
