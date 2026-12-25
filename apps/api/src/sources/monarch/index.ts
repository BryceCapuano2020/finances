import type { Source } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { connectMcp, type FetchFn } from "./mcp.ts";
import { finishAuth, monarchAuth, StateMismatchError, startAuth } from "./oauth.ts";
import { syncMonarch } from "./sync.ts";

export interface MonarchDeps {
  fetch?: FetchFn;
  now?: () => Date;
}

export const monarchSource = (env: Env, deps: MonarchDeps = {}): Source => ({
  name: "monarch",
  sync: async (writer, since) => {
    const fetchFn = deps.fetch ?? fetch;
    const now = deps.now ?? (() => new Date());
    const call = await connectMcp(env.MONARCH_MCP_URL, monarchAuth(env.DB, fetchFn, now), fetchFn);
    const stamp = now().toISOString();
    return syncMonarch(call, writer, since, stamp.slice(0, 10), stamp);
  },
});

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const page = (message: string, status: 200 | 400 | 502 = 200) =>
  new Response(`<!doctype html><title>Monarch</title><p>${escapeHtml(message)}</p>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });

export const monarchAuthRoutes = (deps: MonarchDeps = {}) => {
  const app = new Hono<{ Bindings: Env }>();
  app.get("/start", async (c) => {
    try {
      return c.redirect(await startAuth(c.env, c.env.DB, deps.fetch ?? fetch, deps.now));
    } catch (e) {
      return page(e instanceof Error ? e.message : String(e), 502);
    }
  });
  app.get("/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    if (!code || !state) return page("Monarch did not return a code.", 400);
    try {
      await finishAuth(c.env.DB, deps.fetch ?? fetch, code, state, deps.now);
    } catch (e) {
      if (e instanceof StateMismatchError) return page("Monarch link expired. Connect again.", 400);
      console.error("Monarch connect failed", e);
      return page("Monarch could not connect. Try again.", 502);
    }
    return page("Monarch connected. You can close this tab.");
  });
  return app;
};
