import { Hono } from "hono";
import type { Env } from "../../env.ts";
import type { PlaidDeps } from "./client.ts";
import { handle } from "./handle.ts";
import { plaidItems } from "./items.ts";
import { type Confirmation, confirmLink } from "./link-confirm.ts";
import { reviewLink } from "./link-preview.ts";
import { tryLock, unlock } from "./locks.ts";
import { runPlaidSync } from "./source.ts";

const clock = (deps: PlaidDeps) => (deps.now ?? (() => new Date()))();

const isConfirmation = (body: unknown): body is Confirmation => {
  const b = body as Partial<Confirmation> | null;
  return (
    typeof b?.matches === "object" &&
    b.matches !== null &&
    Object.values(b.matches).every((m) => m === null || typeof m === "string") &&
    (b.likelyAccepted === undefined ||
      (Array.isArray(b.likelyAccepted) && b.likelyAccepted.every((id) => typeof id === "string")))
  );
};

export const linkReviewRoutes = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get(
      "/items/:id/preview",
      handle(deps, async (c, { api, vault }) => {
        const item = await plaidItems(c.env.DB, vault).get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        return c.json(await reviewLink(api, c.env.DB, item, clock(deps)));
      }),
    )
    .post(
      "/items/:id/confirm",
      handle(deps, async (c, { api, vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const item = await items.get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        if (item.status !== "preview") return c.json({ error: "Item is already linked" }, 409);
        const body: unknown = await c.req.json().catch(() => null);
        if (!isConfirmation(body)) return c.json({ error: "matches is required" }, 400);
        const now = clock(deps);
        if (!(await tryLock(c.env.DB, now))) return c.json({ error: "A sync is running" }, 409);
        const result = await confirmLink(
          { api, db: c.env.DB, items, now, timeZone: c.env.APP_TIME_ZONE },
          item,
          body,
        ).finally(() => unlock(c.env.DB));
        if (!result.ok) return c.json({ error: result.error }, 409);
        await items.requestSync(item.itemId, now.toISOString());
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json(result);
      }),
    );
