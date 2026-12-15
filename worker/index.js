import { DurableObject } from "cloudflare:workers";
import { init, run } from "./board.mjs";
import { interpret } from "./ai.mjs";
import assets from "./assets.mjs";

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export class Hotel extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = (...args) => ctx.storage.sql.exec(...args).toArray();
    ctx.storage.transactionSync(() => init(this.sql));
  }
  async fetch(request) {
    const url = new URL(request.url);
    const execute = (...args) =>
      this.ctx.storage.transactionSync(() => run(this.sql, ...args));
    try {
      const raw = await request.text();
      if (raw.length > 100000)
        return json({ detail: "Request too large." }, 413);
      if (
        raw &&
        !request.headers.get("content-type")?.startsWith("application/json")
      )
        return json({ detail: "Send JSON." }, 415);
      let body = {};
      try {
        if (raw) body = JSON.parse(raw);
      } catch {
        return json({ detail: "Invalid JSON." }, 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        return json({ detail: "Expected a JSON object." }, 422);
      const result = execute(
        request.method + " " + url.pathname.slice(5),
        body,
        url.searchParams.get("version"),
      );
      if (!result.infer) return json(result);
      // The original is durable before inference. Recheck the stay after network I/O.
      const parsed = await interpret(result.infer, this.env);
      return json(execute("INTERNAL requests/" + body.id + "/resolve", parsed));
    } catch (e) {
      return json(
        {
          detail: e.status
            ? e.message
            : "Could not save changes. Refresh and try again.",
        },
        e.status || 500,
      );
    }
  }
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      if (!["GET", "PATCH", "POST"].includes(req.method))
        return json({ detail: "Unknown action." }, 405);
      if (
        req.method !== "GET" &&
        req.headers.get("origin") &&
        req.headers.get("origin") !== url.origin
      )
        return json({ detail: "Use same-origin JSON requests." }, 403);
      if (Number(req.headers.get("content-length")) > 100000)
        return json({ detail: "Request too large." }, 413);
      return env.HOTEL.getByName("board").fetch(req);
    }
    const file = assets[url.pathname];
    if (!Array.isArray(file)) return new Response("Not found", { status: 404 });
    const [type, data] = file;
    return new Response(Uint8Array.fromBase64(data), {
      headers: {
        "Content-Type": type,
        "Cache-Control":
          url.pathname === "/"
            ? "no-cache"
            : "public,max-age=31536000,immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};
