import { confirmsErase } from "@finances/core";
import { Hono, type MiddlewareHandler } from "hono";
import { type AccessConfig, personOnly } from "../access.ts";
import type { Env } from "../env.ts";
import { plainObject, stringList } from "../parse.ts";
import { type PlaidDeps, plaidConfig } from "../sources/plaid/client.ts";
import { plaidItems } from "../sources/plaid/items.ts";
import { unlessErasing } from "../sources/plaid/locks.ts";
import { removeAtPlaid } from "../sources/plaid/remove.ts";
import { attemptAllowed, eraseData, erasePreview } from "./erase.ts";

const NO_STORE = { "cache-control": "no-store" };
const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const OPEN_WHILE_ERASING = new Set(["/api/data/delete", "/api/metrics"]);

const NOT_FINISHED = { error: "Delete not finished" };

export const holdWritesWhileErasing: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  if (READS.has(c.req.method) || OPEN_WHILE_ERASING.has(c.req.path)) return next();
  const ran = await unlessErasing(c.env.DB, new Date(), async () => {
    await next();
    return true;
  });
  return ran ? undefined : c.json(NOT_FINISHED, 409);
};

export const holdAssistantsWhileErasing = async (
  request: Request,
  db: D1Database,
  answer: () => Promise<Response>,
): Promise<Response> => {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/mcp") return answer();
  const answered = await unlessErasing(db, new Date(), answer);
  return answered ?? Response.json(NOT_FINISHED, { status: 409 });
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
          kv: c.env.OAUTH_KV,
          unlink: unlinkWith(c.env, deps),
        },
        leaveLinked,
      );
      if (result.status === "unfinished")
        return c.json({ error: "Delete not finished. Try again." }, 409);
      if (result.status === "busy") return c.json({ error: "The app is busy. Try again." }, 409);
      if (result.status === "refused") {
        const { banks, unlinked } = result;
        return c.json({ error: "A bank refused the unlink", banks, unlinked }, 502);
      }
      c.header("Clear-Site-Data", '"cache", "storage"');
      return c.json({ ok: true, leftLinked: result.leftLinked }, 200, NO_STORE);
    });
