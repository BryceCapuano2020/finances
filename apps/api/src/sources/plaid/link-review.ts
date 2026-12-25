import { Hono } from "hono";
import type { Env } from "../../env.ts";
import type { PlaidConfig, PlaidDeps } from "./client.ts";
import { type Ctx, handle } from "./handle.ts";
import { matchingSession } from "./held.ts";
import { heldActions, linkDeps } from "./held-actions.ts";
import { type PlaidItem, plaidItems } from "./items.ts";
import { type Confirmation, linkSession, linkState, startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { reviewLink } from "./link-preview.ts";
import { startIfNothingToMatch } from "./skip-review.ts";
import { runPlaidSync } from "./source.ts";

const clock = (deps: PlaidDeps) => (deps.now ?? (() => new Date()))();

export const isConfirmation = (body: unknown): body is Confirmation => {
  const b = body as Partial<Confirmation> | null;
  return (
    typeof b?.matches === "object" &&
    b.matches !== null &&
    Object.values(b.matches).every((m) => m === null || typeof m === "string") &&
    (b.seen === undefined ||
      [b.seen?.now, b.seen?.after, b.seen?.left].every((n) => typeof n === "number")) &&
    (b.likelyAccepted === undefined ||
      (Array.isArray(b.likelyAccepted) &&
        b.likelyAccepted.every((id) => typeof id === "string"))) &&
    (b.parts === undefined ||
      (typeof b.parts === "object" &&
        b.parts !== null &&
        Object.values(b.parts).every((id) => typeof id === "string"))) &&
    (b.finished === undefined ||
      (Array.isArray(b.finished) && b.finished.every((id) => typeof id === "string")))
  );
};

export const runLink = async (env: Env, deps: PlaidDeps, config: PlaidConfig, itemId: string) => {
  const at = linkDeps(env, deps, config);
  if ((await driveLink(at, itemId)) !== "live") return;
  await at.items.requestSync(itemId, at.now.toISOString());
  await runPlaidSync(env, deps);
};

export const kickLink = (c: Ctx, deps: PlaidDeps, config: PlaidConfig, itemId: string) => {
  c.executionCtx.waitUntil(runLink(c.env, deps, config, itemId));
};

export const skipReview = async (
  env: Env,
  deps: PlaidDeps,
  config: PlaidConfig,
  itemId: string,
) => {
  const item = await plaidItems(env.DB, config.vault).get(itemId);
  if (item && (await startIfNothingToMatch(linkDeps(env, deps, config), item)))
    await runLink(env, deps, config, itemId);
};

const latestSession = async (db: D1Database, itemId: string) =>
  (await matchingSession(db, itemId)) ??
  (
    await db
      .prepare(
        `SELECT session_id AS id FROM plaid_held_accounts
         WHERE item_id = ? AND (matched_at IS NOT NULL OR answer_json IS NOT NULL)
         ORDER BY COALESCE(matched_at, json_extract(answer_json, '$.at')) DESC,
           answer_json IS NULL DESC LIMIT 1`,
      )
      .bind(itemId)
      .first<{ id: string }>()
  )?.id ??
  linkSession(itemId);

const stateOf = async (c: Ctx, itemId: string) => ({
  ...(await linkState(c.env.DB, itemId)),
  linkSession: await latestSession(c.env.DB, itemId),
});

const atLiveBank = (item: PlaidItem) => item.status === "live" || item.status === "paused";

export const previewItem = async (
  env: Env,
  deps: PlaidDeps,
  { api, vault }: PlaidConfig,
  item: PlaidItem,
) =>
  atLiveBank(item)
    ? heldActions(env, deps).preview(item.itemId)
    : {
        ok: true as const,
        preview: await reviewLink(api, env.DB, item, clock(deps), plaidItems(env.DB, vault)),
      };

export const confirmItem = (
  env: Env,
  deps: PlaidDeps,
  config: PlaidConfig,
  item: PlaidItem,
  body: Confirmation,
) =>
  atLiveBank(item)
    ? heldActions(env, deps).confirm(item.itemId, body)
    : startLink(linkDeps(env, deps, config), item, body);

export const linkReviewRoutes = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get(
      "/items/:id/preview",
      handle(deps, async (c, config) => {
        const item = await plaidItems(c.env.DB, config.vault).get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        const read = await previewItem(c.env, deps, config, item);
        return read.ok ? c.json(read.preview) : c.json({ error: read.error }, read.status);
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
        const item = await plaidItems(c.env.DB, config.vault).get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        const body: unknown = await c.req.json().catch(() => null);
        if (!isConfirmation(body)) return c.json({ error: "matches is required" }, 400);
        const started = await confirmItem(c.env, deps, config, item, body);
        if (!started.ok) {
          const stale = "stale" in started && started.stale;
          return c.json({ error: started.error, ...(stale ? { stale } : {}) }, 409);
        }
        kickLink(c, deps, config, item.itemId);
        return c.json(await stateOf(c, item.itemId), 202);
      }),
    );
