import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { mosRatings, votes as votesTable } from "@bulbul-arena/db";
import { appRouter } from "@bulbul-arena/api/routers/index";
import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { db } from "./services";

const app = new Hono();

app.use(logger());
app.use(
  "/*",
  cors({
    origin: ENV.CORS_ORIGIN,
    allowMethods: ["GET", "POST", "OPTIONS"],
  }),
);

app.use(
  "/trpc/*",
  trpcServer({
    endpoint: "/trpc",
    router: appRouter,
    createContext: (_opts, context) => {
      return createContext({ context });
    },
  }),
);

// Container readiness probe (Cloudflare Containers Worker waits for this before routing).
app.get("/health", (c) => c.text("ok"));

// Cloudflare Containers disk is ephemeral: the Durable Object snapshots mutable rows
// (arena votes, MOS ratings) into its own storage after each vote and restores them
// after a container cold start. Header gates the endpoints from public traffic.
const internalHeader = "x-bulbul-internal";
app.get("/internal/state", async (c) => {
  if (c.req.header(internalHeader) !== "1") return c.text("Not found", 404);
  const [votesRows, mosRows] = await Promise.all([
    db.select().from(votesTable),
    db.select().from(mosRatings),
  ]);
  return c.json({ votes: votesRows, mosRatings: mosRows });
});
app.post("/internal/state", async (c) => {
  if (c.req.header(internalHeader) !== "1") return c.text("Not found", 404);
  const body = (await c.req.json()) as {
    votes?: (typeof votesTable.$inferInsert)[];
    mosRatings?: (typeof mosRatings.$inferInsert)[];
  };
  for (const row of body.votes ?? []) {
    await db.insert(votesTable).values(row).onConflictDoNothing();
  }
  for (const row of body.mosRatings ?? []) {
    await db.insert(mosRatings).values(row).onConflictDoNothing();
  }
  return c.json({ ok: true, votes: body.votes?.length ?? 0, mosRatings: body.mosRatings?.length ?? 0 });
});

const CLIPS_DIR = path.resolve(import.meta.dir, "../../..", "data", "clips");

app.get("/clips/:file", async (c) => {
  const file = c.req.param("file");
  if (!/^[a-f0-9]{6,32}\.wav$/.test(file)) return c.text("Not found", 404);
  try {
    const buf = await readFile(path.join(CLIPS_DIR, file));
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "audio/wav",
        "content-length": String(buf.length),
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return c.text("Not found", 404);
  }
});

// In production / tunnel deployments the same process also serves the built web app
// (apps/web/dist), so one port serves UI + tRPC + clip audio.
const WEB_DIST = path.resolve(import.meta.dir, "../../web/dist");
if (existsSync(path.join(WEB_DIST, "index.html"))) {
  app.get("/assets/:file", async (c) => {
    const file = c.req.param("file");
    if (!/^[A-Za-z0-9_.-]+$/.test(file)) return c.text("Not found", 404);
    try {
      const buf = await readFile(path.join(WEB_DIST, "assets", file));
      const contentType = file.endsWith(".css")
        ? "text/css; charset=utf-8"
        : file.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : file.endsWith(".svg")
            ? "image/svg+xml"
            : "application/octet-stream";
      return new Response(new Uint8Array(buf), {
        headers: { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable" },
      });
    } catch {
      return c.text("Not found", 404);
    }
  });
  app.get("*", async (c) => {
    const html = await readFile(path.join(WEB_DIST, "index.html"));
    return c.html(html.toString());
  });
} else {
  app.get("/", (c) => c.text("OK"));
}

// Explicit serve: Bun's default export auto-serve bound to localhost, which Cloudflare
// Containers' TCP port forwarding cannot reach. Listen on all interfaces instead.
const port = Number(process.env.PORT ?? 3000);
Bun.serve({ port, hostname: "0.0.0.0", fetch: app.fetch });
