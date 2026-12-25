import { opaqueRef, todayIso } from "@finances/core";
import { Hono } from "hono";
import { forgetKept } from "../../db/write/kept-removal.ts";
import type { Env } from "../../env.ts";
import { optionalString, plainObject } from "../../parse.ts";
import { emitFor } from "../../telemetry/context.ts";
import { ledgerFor, type PlaidConfig, type PlaidDeps, PlaidError } from "./client.ts";
import { type Ctx, handle } from "./handle.ts";
import { matchingSession } from "./held.ts";
import { heldActions } from "./held-actions.ts";
import { editedSinceMatch, undoHeld } from "./held-undo.ts";
import { type PlaidItems, type PublicItem, plaidItems } from "./items.ts";
import { kickLink, linkReviewRoutes, skipReview } from "./link-review.ts";
import { institutionLogos } from "./logos.ts";
import { historyDone } from "./pages.ts";
import { runRoutes } from "./run-routes.ts";
import { syncRuns } from "./runs.ts";
import { syncRunning } from "./sync-now.ts";

const PRODUCTS = {
  banking: { products: ["transactions"], transactions: { days_requested: 730 } },
  investments: { products: ["investments"] },
};

const clock = (deps: PlaidDeps) => (deps.now ?? (() => new Date()))();

const linkItem = async (
  c: Ctx,
  { api, vault }: PlaidConfig,
  deps: PlaidDeps,
  publicToken: string,
  institution: { name?: string | undefined; id?: string | undefined },
) => {
  const res = await api<{ access_token: string; item_id: string }>("/item/public_token/exchange", {
    public_token: publicToken,
  });
  await plaidItems(c.env.DB, vault).add(
    {
      itemId: res.item_id,
      institutionName: institution.name || "Unknown institution",
      institutionId: institution.id ?? null,
      accessToken: res.access_token,
      status: "preview",
    },
    clock(deps).toISOString(),
  );
  return res.item_id;
};

const gatheringHistory = (listed: PublicItem[]) =>
  listed.filter((item) => item.status === "preview" && !item.historyReady);

const loadProducts = async (
  api: PlaidConfig["api"],
  items: PlaidItems,
  itemId: string,
  accessToken: string,
) => {
  const { item } = await api<{ item: { products: string[] } }>("/item/get", {
    access_token: accessToken,
  });
  await items.setProducts(itemId, item.products);
  return item.products;
};

const markHistoryReady = async (
  items: PlaidItems,
  api: PlaidConfig["api"],
  gathering: PublicItem[],
  stamp: string,
  onReady: (itemId: string) => Promise<void>,
) => {
  for (const item of gathering) {
    // One bank's failed lookup leaves the others to be readied.
    try {
      const found = await items.get(item.itemId);
      if (!found) continue;
      const { accessToken } = found;
      const products = found.products ?? (await loadProducts(api, items, item.itemId, accessToken));
      // A bank linked for investments only has no bank history, and is never asked for it.
      if (!products.includes("transactions") || (await historyDone(api, accessToken))) {
        await items.patch(item.itemId, { historyReady: true }, stamp);
        await onReady(item.itemId);
      }
    } catch (e) {
      console.error("history check failed", e);
    }
  }
};

const removeAtPlaid = (api: PlaidConfig["api"], accessToken: string) =>
  api("/item/remove", { access_token: accessToken }).catch((e: unknown) => {
    if (!(e instanceof PlaidError && e.code === "ITEM_NOT_FOUND")) throw e;
  });

const removeItem = (deps: PlaidDeps) =>
  handle(deps, async (c, { api, vault }) => {
    const items = plaidItems(c.env.DB, vault);
    const itemId = c.req.param("id") ?? "";
    const accessToken = await items.accessToken(itemId);
    if (!accessToken) return c.json({ error: "Unknown item" }, 404);
    const session = await matchingSession(c.env.DB, itemId);
    const edited = session && (await editedSinceMatch(c.env.DB, session));
    if (edited) return c.json({ error: edited }, 409);
    await removeAtPlaid(api, accessToken);
    if (session) await undoHeld(c.env.DB, itemId, session, clock(deps).toISOString());
    const closedOn = todayIso(clock(deps), c.env.APP_TIME_ZONE);
    const ledger = ledgerFor(deps, c.env.DB);
    const accountIds = await items.accountIds(itemId);
    await forgetKept(c.env.DB, accountIds);
    await ledger.closeAccounts(accountIds, closedOn);
    await items.remove(itemId);
    return c.json({ ok: true });
  });

const discardItem = (deps: PlaidDeps) =>
  handle(deps, async (c, { api, vault }) => {
    const items = plaidItems(c.env.DB, vault);
    const item = await items.get(c.req.param("id") ?? "");
    if (!item) return c.json({ error: "Unknown item" }, 404);
    if (item.status === "linking") return c.json({ error: "Item is already linked" }, 409);
    if (item.status !== "preview") {
      const held = await heldActions(c.env, deps).discard(item.itemId);
      return held.ok ? c.json({ ok: true }) : c.json({ error: held.error }, held.status);
    }
    await removeAtPlaid(api, item.accessToken);
    await syncRuns(c.env.DB).forget(item.itemId);
    await items.remove(item.itemId);
    return c.json({ ok: true });
  });

export const plaidRoutes = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get("/logos", async (c) => c.json(await institutionLogos(c.env.DB).urls()))
    .post(
      "/link-token",
      handle(deps, async (c, { api, vault }) => {
        const raw = plainObject(await c.req.json().catch(() => null)) ?? {};
        const itemId = optionalString(raw, "itemId");
        const rawKind = optionalString(raw, "kind");
        const kind = rawKind ?? "banking";
        if (itemId === null) return c.json({ error: "itemId must be a string" }, 400);
        if (!itemId && (rawKind === null || !Object.hasOwn(PRODUCTS, kind)))
          return c.json({ error: "Unknown kind" }, 400);
        const accessToken = itemId ? await plaidItems(c.env.DB, vault).accessToken(itemId) : null;
        if (itemId && !accessToken) return c.json({ error: "Unknown item" }, 404);
        const addAccounts = itemId !== undefined && raw.addAccounts === true;
        const res = await api<{ link_token: string }>("/link/token/create", {
          client_name: "Ingot",
          language: "en",
          country_codes: ["US"],
          user: { client_user_id: "owner" },
          webhook: `${c.env.APP_ORIGIN}/webhooks/plaid`,
          redirect_uri: `${c.env.APP_ORIGIN}/connect/oauth`,
          ...(accessToken
            ? {
                access_token: accessToken,
                ...(addAccounts ? { update: { account_selection_enabled: true } } : {}),
              }
            : {
                ...PRODUCTS[kind as keyof typeof PRODUCTS],
                additional_consented_products: ["liabilities"],
              }),
        });
        return c.json({ linkToken: res.link_token });
      }),
    )
    .post(
      "/exchange",
      handle(deps, async (c, config) => {
        const raw = plainObject(await c.req.json().catch(() => null)) ?? {};
        const body = {
          public_token: optionalString(raw, "public_token") ?? undefined,
          institution_name: optionalString(raw, "institution_name") ?? undefined,
          institution_id: optionalString(raw, "institution_id") ?? undefined,
        };
        if (!body.public_token) return c.json({ error: "public_token is required" }, 400);
        if (["institution_name", "institution_id"].some((k) => optionalString(raw, k) === null))
          return c.json({ error: "institution fields must be strings" }, 400);
        const existing = body.institution_id
          ? await plaidItems(c.env.DB, config.vault).byInstitution(body.institution_id)
          : null;
        if (existing) {
          emitFor(c.env, "plaid.exchange", { outcome: "reconnect", itemRef: opaqueRef(existing) });
          return c.json({ error: "Use Reconnect", itemId: existing }, 409);
        }
        const itemId = await linkItem(c, config, deps, body.public_token, {
          name: body.institution_name,
          id: body.institution_id,
        });
        emitFor(c.env, "plaid.exchange", { outcome: "ok", itemRef: opaqueRef(itemId) });
        return c.json({ itemId });
      }),
    )
    .post("/sandbox-item", async (c) =>
      c.env.PLAID_ENV !== "sandbox"
        ? c.json({ error: "Not found" }, 404)
        : handle(deps, async (c, config) => {
            const created = await config.api<{ public_token: string }>(
              "/sandbox/public_token/create",
              { institution_id: "ins_109508", initial_products: ["transactions"] },
            );
            return c.json({
              itemId: await linkItem(c, config, deps, created.public_token, { name: "Sandbox" }),
            });
          })(c),
    )
    .get(
      "/items",
      handle(deps, async (c, config) => {
        const { api, vault } = config;
        const items = plaidItems(c.env.DB, vault);
        const listed = await items.list();
        const stamp = clock(deps).toISOString();
        for (const item of listed)
          if (item.status === "linking" || item.matching) kickLink(c, deps, config, item.itemId);
        const gathering = gatheringHistory(listed);
        if (gathering.length > 0)
          c.executionCtx.waitUntil(
            markHistoryReady(items, api, gathering, stamp, (id) =>
              skipReview(c.env, deps, config, id),
            ).catch(() => undefined),
          );
        const syncing = await syncRunning(c.env.DB, clock(deps));
        return c.json({ items: listed, ...(syncing && { syncing }) });
      }),
    )
    .delete("/items/:id", removeItem(deps))
    .post("/items/:id/remove", removeItem(deps))
    .post("/items/:id/discard", discardItem(deps))
    .route("/", linkReviewRoutes(deps))
    .route("/", runRoutes(deps));
