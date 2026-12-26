// Standalone web server: serves the built client and the single
// POST /actions endpoint it calls. There is no login in this app —
// the network boundary is the access control. Default bind is
// loopback only; for phone access bind a private-network address
// (e.g. a Tailscale IP) via JLEDGER_HOST, never 0.0.0.0 / port
// forwarding. See docs/standalone.md.

import { join, normalize } from "node:path";
import { callAction, openLedger } from "./core";

const host = process.env.JLEDGER_HOST ?? "127.0.0.1";
const port = Number(process.env.JLEDGER_PORT ?? process.env.PORT ?? 8787);
const ledger = openLedger();
const distDir = join(import.meta.dir, "..", "client", "dist");

const allowedHosts = new Set(["127.0.0.1", "localhost", "[::1]", host]);

function hostnameOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

const server = Bun.serve({
  hostname: host,
  port,
  async fetch(req) {
    const url = new URL(req.url);
    const reqHost = hostnameOf(req.headers.get("host"));
    if (!reqHost || !allowedHosts.has(reqHost)) {
      return json({ ok: false, error: "forbidden host" }, 403);
    }
    const origin = req.headers.get("origin");
    if (origin) {
      let originHost: string | null = null;
      try {
        originHost = new URL(origin).hostname;
      } catch {
        originHost = null;
      }
      if (originHost !== reqHost) {
        return json({ ok: false, error: "forbidden origin" }, 403);
      }
    }

    if (url.pathname === "/actions") {
      if (req.method !== "POST") {
        return json({ ok: false, error: "POST only" }, 405);
      }
      const contentType = req.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        return json({ ok: false, error: "JSON only" }, 415);
      }
      let body: { action?: unknown; args?: unknown };
      try {
        body = (await req.json()) as typeof body;
      } catch {
        return json({ ok: false, error: "invalid JSON" }, 400);
      }
      if (typeof body.action !== "string") {
        return json({ ok: false, error: "action is required" }, 400);
      }
      try {
        const data = await callAction(ledger, body.action, body.args ?? {});
        return json({ ok: true, data });
      } catch (err) {
        return json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          400,
        );
      }
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return json({ ok: false, error: "not found" }, 404);
    }
    const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const filePath = normalize(join(distDir, rel));
    if (!filePath.startsWith(distDir)) {
      return json({ ok: false, error: "not found" }, 404);
    }
    const file = Bun.file(filePath);
    if (await file.exists()) return new Response(file);
    // SPA fallback for client-side routes.
    const index = Bun.file(join(distDir, "index.html"));
    if (await index.exists()) return new Response(index);
    return json(
      { ok: false, error: "client not built; run: bun run build:client" },
      503,
    );
  },
});

console.log(`JLedger standalone: http://${host}:${server.port}`);
