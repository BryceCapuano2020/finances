import { Hono } from "hono";
import type { Env } from "../../env.ts";
import type { PlaidConfig, PlaidDeps } from "./client.ts";
import { type Ctx, handle } from "./handle.ts";
import { plaidItems } from "./items.ts";
import { type Confirmation, linkSession, linkState, startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { reviewLink } from "./link-preview.ts";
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

const confirmDeps = (c: Ctx, deps: PlaidDeps, { api, vault }: PlaidConfig) => ({
  api,
  db: c.env.DB,
  items: plaidItems(c.env.DB, vault),
  now: clock(deps),
  timeZone: c.env.APP_TIME_ZONE,
});

export const kickLink = (c: Ctx, deps: PlaidDeps, config: PlaidConfig, itemId: string) => {
  const linkDeps = confirmDeps(c, deps, config);
  c.executionCtx.waitUntil(
    driveLink(linkDeps, itemId).then(async (status) => {
      if (status !== "live") return;
      await linkDeps.items.requestSync(itemId, linkDeps.now.toISOString());
      await runPlaidSync(c.env, deps);
    }),
  );
};

const stateOf = async (c: Ctx, itemId: string) => ({
  ...(await linkState(c.env.DB, itemId)),
  linkSession: linkSession(itemId),
});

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
    .get(
      "/items/:id/link",
      handle(deps, async (c, config) => {
        const itemId = c.req.param("id") ?? "";
        const state = await stateOf(c, itemId);
        if (!state.status) return c.json({ error: "Unknown item" }, 404);
        if (state.status === "linking") kickLink(c, deps, config, itemId);
        return c.json(state);
      }),
    )
    .post(
      "/items/:id/confirm",
      handle(deps, async (c, config) => {
        const linkDeps = confirmDeps(c, deps, config);
        const item = await linkDeps.items.get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        if (item.status !== "preview" && item.status !== "linking")
          return c.json({ error: "Item is already linked" }, 409);
        const body: unknown = await c.req.json().catch(() => null);
        if (!isConfirmation(body)) return c.json({ error: "matches is required" }, 400);
        const started = await startLink(linkDeps, item, body);
        if (!started.ok) return c.json({ error: started.error }, 409);
        kickLink(c, deps, config, item.itemId);
        return c.json(await stateOf(c, item.itemId), 202);
      }),
    );
