import { confirmsErase } from "@finances/core";
import { Hono, type MiddlewareHandler } from "hono";
import { type AccessConfig, personOnly } from "../access.ts";
import { unguarded } from "../db/write/guarded.ts";
import type { Env } from "../env.ts";
import { plainObject, stringList } from "../parse.ts";
import { type PlaidDeps, plaidConfig } from "../sources/plaid/client.ts";
import { plaidItems } from "../sources/plaid/items.ts";
import { ERASE_DONE, ERASE_LOCK, isLocked, unlock } from "../sources/plaid/locks.ts";
import { removeAtPlaid } from "../sources/plaid/remove.ts";
import { attemptAllowed, eraseData, erasePreview } from "./erase.ts";

const NO_STORE = { "cache-control": "no-store" };

export const sayWhenDeleting: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const startedAt = new Date();
  await next();
  if (c.res.status < 500) return;
  const db = unguarded(c.env.DB);
  if ((await isLocked(db, new Date(), ERASE_LOCK)) || (await isLocked(db, startedAt, ERASE_DONE)))
    c.res = Response.json({ error: "A delete is running" }, { status: 409 });
};

const PLAID_WAIT_MS = 15_000;

const unlinkWith = (env: Env, deps: PlaidDeps) => async (itemId: string) => {
  const config = await plaidConfig(env, {
    ...deps,
    fetch: (url, init) =>
      (deps.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(PLAID_WAIT_MS) }),
  });
  if (!config) throw new Error("Plaid not configured");
  const items = plaidItems(env.DB, config.vault);
  const token = await items.accessToken(itemId);
  if (!token) return;
  await removeAtPlaid(config.api, token);
  const stamp = new Date().toISOString();
  await items.setError(itemId, "USER_PERMISSION_REVOKED", stamp);
  await items.setStatus(itemId, "paused", stamp);
};

export const eraseRoutes = (access: (env: Env) => AccessConfig | null, deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get("/erase", async (c) =>
      c.json(await erasePreview(unguarded(c.env.DB), new Date()), 200, NO_STORE),
    )
    .post("/delete", personOnly(access), async (c) => {
      const body = plainObject(await c.req.json().catch(() => null)) ?? {};
      if (!confirmsErase(body.confirm)) return c.json({ error: "Type DELETE to confirm" }, 400);
      const leaveLinked =
        body.leaveLinked === undefined ? [] : stringList({ max: 100 })(body.leaveLinked);
      if (!leaveLinked) return c.json({ error: "leaveLinked must list bank ids" }, 400);
      const db = unguarded(c.env.DB);
      const attempt = await attemptAllowed(db, new Date());
      if (!attempt) return c.json({ error: "Too many tries. Wait ten minutes." }, 429);
      const run = eraseData(
        {
          db,
          now: () => new Date(),
          kv: c.env.OAUTH_KV,
          unlink: unlinkWith({ ...c.env, DB: db }, deps),
        },
        leaveLinked,
      );
      c.executionCtx.waitUntil(run.catch(() => undefined));
      const result = await run;
      if (result.status === "unfinished")
        return c.json({ error: "Delete not finished. Try again." }, 409);
      if (result.status === "busy") return c.json({ error: "The app is busy. Try again." }, 409);
      if (result.status === "refused") {
        await unlock(db, attempt);
        const { banks, unlinked } = result;
        return c.json({ error: "A bank refused the unlink", banks, unlinked }, 502);
      }
      c.header("Clear-Site-Data", '"cache", "storage"');
      return c.json({ ok: true, leftLinked: result.leftLinked }, 200, NO_STORE);
    });
