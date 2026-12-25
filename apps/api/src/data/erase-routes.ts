import { confirmsErase } from "@finances/core";
import { Hono, type MiddlewareHandler } from "hono";
import { type AccessConfig, personOnly } from "../access.ts";
import type { Env } from "../env.ts";
import { plainObject, stringList } from "../parse.ts";
import { type PlaidDeps, plaidConfig } from "../sources/plaid/client.ts";
import { plaidItems } from "../sources/plaid/items.ts";
import { ERASE_LOCK, isLocked } from "../sources/plaid/locks.ts";
import { removeAtPlaid } from "../sources/plaid/remove.ts";
import { attemptAllowed, eraseData, erasePreview } from "./erase.ts";

const NO_STORE = { "cache-control": "no-store" };
const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const OPEN_WHILE_ERASING = new Set(["/api/data/delete", "/api/metrics"]);

export const holdWritesWhileErasing: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  if (READS.has(c.req.method) || OPEN_WHILE_ERASING.has(c.req.path)) return next();
  if (await isLocked(c.env.DB, new Date(), ERASE_LOCK))
    return c.json({ error: "Delete not finished" }, 409);
  return next();
};

const unlinkWith = (env: Env, deps: PlaidDeps) => async (itemId: string) => {
  const config = await plaidConfig(env, deps);
  if (!config) throw new Error("Plaid not configured");
  const token = await plaidItems(env.DB, config.vault).accessToken(itemId);
  if (token) await removeAtPlaid(config.api, token);
};

export const eraseRoutes = (access: (env: Env) => AccessConfig | null, deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get("/erase", async (c) => c.json(await erasePreview(c.env.DB, new Date()), 200, NO_STORE))
    .post("/delete", personOnly(access), async (c) => {
      const body = plainObject(await c.req.json().catch(() => null)) ?? {};
      if (!confirmsErase(body.confirm)) return c.json({ error: "Type DELETE to confirm" }, 400);
      const leaveLinked =
        body.leaveLinked === undefined ? [] : stringList({ max: 100 })(body.leaveLinked);
      if (!leaveLinked) return c.json({ error: "leaveLinked must list bank ids" }, 400);
      if (!(await attemptAllowed(c.env.DB, new Date())))
        return c.json({ error: "Too many tries. Wait ten minutes." }, 429);
      const result = await eraseData(
        {
          db: c.env.DB,
          now: () => new Date(),
          helpers: c.env.OAUTH_PROVIDER,
          unlink: unlinkWith(c.env, deps),
        },
        leaveLinked,
      );
      if (result.status === "busy") return c.json({ error: "A sync is running. Try again." }, 409);
      if (result.status === "refused")
        return c.json({ error: "A bank refused the unlink", banks: result.banks }, 502);
      c.header("Clear-Site-Data", '"cache", "storage"');
      return c.json({ ok: true, leftLinked: result.leftLinked }, 200, NO_STORE);
    });
