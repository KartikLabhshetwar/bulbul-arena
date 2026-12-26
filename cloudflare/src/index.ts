/**
 * Cloudflare Containers entrypoint.
 *
 * The Worker forwards every request (web UI, tRPC API, clip audio) to one stateful
 * Container running the existing Hono + Bun server from the repo Dockerfile. Everything
 * shares one origin.
 *
 * Persistence: container disk is ephemeral (a cold start resets it to the image, which
 * already has the 72 eval runs + bug cards). Arena votes / MOS ratings are snapshotted
 * into Durable Object storage after each vote and re-imported before traffic after a
 * cold start, so human votes survive container sleep/restarts without external DB.
 */
import { DurableObject } from "cloudflare:workers";

interface Env {
  BULBUL_ARENA: DurableObjectNamespace<BulbulArenaContainer>;
}

interface PersistedState {
  votes: unknown[];
  mosRatings: unknown[];
}

const PORT = 3000;
const INSTANCE_NAME = "main";
// Keep the container warm for 10 minutes between requests (documented value; longer
// platform values have been rejected with the 6-hour disconnected limit error).
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
const INTERNAL_HEADER = "x-bulbul-internal";

export class BulbulArenaContainer extends DurableObject<Env> {
  private starting: Promise<void> | undefined;
  private monitoring: Promise<void> | undefined;
  private restored = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
      this.observeExit();
    }
  }

  async fetch(request: Request): Promise<Response> {
    this.starting ??= this.startAndWaitForPort().finally(() => {
      this.starting = undefined;
    });
    await this.starting;

    const url = new URL(request.url);
    const originalPath = url.pathname;
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");

    const response = await this.ctx.container!.getTcpPort(PORT).fetch(forwarded);
    if (request.method === "POST" && originalPath.startsWith("/trpc/arena.vote")) {
      this.ctx.waitUntil(this.saveState());
    }
    return response;
  }

  private async startAndWaitForPort(): Promise<void> {
    const container = this.ctx.container!;
    // durable_object policy: deployments do not auto-replace a running container. If the
    // running instance uses an older image digest, stop it so the new image boots.
    if (container.running) {
      const info = await container.inspect();
      if (info?.image && info.image !== container.images.base) {
        await container.destroy("image updated on deploy");
        for (let i = 0; i < 50 && container.running; i++) await scheduler.wait(100);
      }
    }
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: "lite",
        enableInternet: false,
      });
      // Fresh container filesystem — restore the vote snapshot once it is reachable.
      this.restored = false;
    }
    this.observeExit();
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);

    const port = container.getTcpPort(PORT);
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await port.fetch("http://container/health", {
          signal: AbortSignal.timeout(2000),
        });
        await response.body?.cancel();
        if (response.ok) break;
      } catch {
        // Port not listening yet during Bun boot — retry the readiness probe only.
      }
      if (attempt === 149) throw new Error(`Container did not become ready on port ${PORT}`);
      await scheduler.wait(400);
    }
    if (!this.restored) {
      await this.restoreState();
      this.restored = true;
    }
  }

  private async restoreState(): Promise<void> {
    const stored = await this.ctx.storage.get<PersistedState>("state");
    if (!stored || ((stored.votes?.length ?? 0) === 0 && (stored.mosRatings?.length ?? 0) === 0)) {
      return;
    }
    const response = await this.ctx.container!.getTcpPort(PORT).fetch(
      "http://container/internal/state",
      {
        method: "POST",
        headers: { "content-type": "application/json", [INTERNAL_HEADER]: "1" },
        body: JSON.stringify(stored),
      },
    );
    await response.body?.cancel();
    if (!response.ok) console.error(`Failed to restore state: HTTP ${response.status}`);
  }

  private async saveState(): Promise<void> {
    try {
      const response = await this.ctx.container!.getTcpPort(PORT).fetch(
        "http://container/internal/state",
        { headers: { [INTERNAL_HEADER]: "1" } },
      );
      if (!response.ok) {
        console.error(`Failed to snapshot state: HTTP ${response.status}`);
        return;
      }
      const state = (await response.json()) as PersistedState;
      await this.ctx.storage.put("state", state);
    } catch (error) {
      console.error("Failed to snapshot state:", error);
    }
  }

  private observeExit(): void {
    if (this.monitoring) return;
    this.monitoring = this.ctx
      .container!.monitor()
      .then(() => console.log("Container exited successfully"))
      .catch((error: unknown) => console.error("Container failed:", error))
      .finally(() => {
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.BULBUL_ARENA.getByName(INSTANCE_NAME).fetch(request);
  },
} satisfies ExportedHandler<Env>;
