import type { Context } from "hono";
import type { Env } from "../../env.ts";
import { type PlaidConfig, type PlaidDeps, PlaidError, plaidConfig } from "./client.ts";

export type Ctx = Context<{ Bindings: Env }>;

export const handle =
  (deps: PlaidDeps, run: (c: Ctx, config: PlaidConfig) => Promise<Response>) => async (c: Ctx) => {
    const config = await plaidConfig(c.env, deps);
    if (!config) return c.json({ error: "Plaid not configured" }, 503);
    try {
      return await run(c, config);
    } catch (e) {
      if (e instanceof PlaidError) return c.json({ error: e.code, message: e.message }, 502);
      throw e;
    }
  };
