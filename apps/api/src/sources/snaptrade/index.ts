import type { Source } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { type Fetch, snaptradeClient } from "./client.ts";
import { mapAccount, mapPositions, type RawAccount, type RawPosition } from "./map.ts";
import { ensureUser, loadUser } from "./user.ts";

const successPage =
  "<!doctype html><title>SnapTrade</title><h1>SnapTrade connected</h1><p>You can close this tab.</p>";

export const snaptradeAuthRoutes = (fetchFn: Fetch = fetch) => {
  const app = new Hono<{ Bindings: Env }>();
  app.get("/start", async (c) => {
    const client = snaptradeClient(c.env, fetchFn);
    const user = await ensureUser(c.env.DB, client);
    const { redirectURI } = await client.call<{ redirectURI: string }>(
      "POST",
      "/snapTrade/login",
      user,
      { customRedirect: new URL("/callback", c.req.url).toString() },
    );
    return c.redirect(redirectURI, 302);
  });
  app.get("/callback", (c) => c.html(successPage));
  return app;
};

export const snaptradeSource = (env: Env, fetchFn: Fetch = fetch): Source => ({
  name: "snaptrade",
  sync: async (writer) => {
    const user = await loadUser(env.DB);
    if (!user)
      return {
        source: "snaptrade",
        ok: false,
        counts: {},
        error: "No SnapTrade user registered. Visit /auth/snaptrade/start first.",
      };
    const client = snaptradeClient(env, fetchFn);
    try {
      const { results } = await client.call<{ results: RawAccount[] }>(
        "GET",
        "/accounts/all",
        user,
      );
      const now = new Date().toISOString();
      const accounts = results
        .filter((a) => a.kind === "investment")
        .map((a) => mapAccount(a, now));
      await writer.upsertAccounts(accounts);
      let holdings = 0;
      for (const account of accounts) {
        const positions = await client.call<{ results: RawPosition[] }>(
          "GET",
          `/accounts/${account.externalId}/positions/all`,
          user,
        );
        const mapped = mapPositions(account.id, positions.results);
        await writer.replaceHoldings(account.id, mapped);
        holdings += mapped.length;
      }
      return { source: "snaptrade", ok: true, counts: { accounts: accounts.length, holdings } };
    } catch (e) {
      return {
        source: "snaptrade",
        ok: false,
        counts: {},
        error: e instanceof Error ? e.message : String(e),
      };
    }
  },
});
