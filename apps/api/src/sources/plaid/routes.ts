import { opaqueRef, todayIso } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { emitFor } from "../../telemetry/context.ts";
import { ledgerFor, type PlaidConfig, type PlaidDeps, PlaidError } from "./client.ts";
import { type Ctx, handle } from "./handle.ts";
import { type PlaidItems, type PublicItem, plaidItems } from "./items.ts";
import { kickLink, linkReviewRoutes } from "./link-review.ts";
import { institutionLogos } from "./logos.ts";
import { historyDone } from "./pages.ts";
import { runRoutes } from "./run-routes.ts";
import { syncRuns } from "./runs.ts";
import { runPlaidSync } from "./source.ts";

const PRODUCTS = {
  banking: { products: ["transactions"], transactions: { days_requested: 730 } },
  investments: { products: ["investments"] },
};

interface ExchangeBody {
  public_token?: string;
  institution_name?: string;
  institution_id?: string;
}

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

const markHistoryReady = async (
  items: PlaidItems,
  api: PlaidConfig["api"],
  gathering: PublicItem[],
  stamp: string,
) => {
  for (const item of gathering) {
    const token = await items.accessToken(item.itemId);
    if (token && (await historyDone(api, token)))
      await items.patch(item.itemId, { historyReady: true }, stamp);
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
    await removeAtPlaid(api, accessToken);
    const closedOn = todayIso(clock(deps), c.env.APP_TIME_ZONE);
    await ledgerFor(deps, c.env.DB).closeAccounts(await items.accountIds(itemId), closedOn);
    await items.remove(itemId);
    return c.json({ ok: true });
  });

const discardItem = (deps: PlaidDeps) =>
  handle(deps, async (c, { api, vault }) => {
    const items = plaidItems(c.env.DB, vault);
    const item = await items.get(c.req.param("id") ?? "");
    if (!item) return c.json({ error: "Unknown item" }, 404);
    if (item.status !== "preview") return c.json({ error: "Item is already linked" }, 409);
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
        const { itemId, kind = "banking" } = await c.req
          .json<{ itemId?: string; kind?: string }>()
          .catch((): { itemId?: string; kind?: string } => ({}));
        if (!itemId && !Object.hasOwn(PRODUCTS, kind))
          return c.json({ error: "Unknown kind" }, 400);
        const accessToken = itemId ? await plaidItems(c.env.DB, vault).accessToken(itemId) : null;
        if (itemId && !accessToken) return c.json({ error: "Unknown item" }, 404);
        const res = await api<{ link_token: string }>("/link/token/create", {
          client_name: "Ingot",
          language: "en",
          country_codes: ["US"],
          user: { client_user_id: "owner" },
          webhook: `${c.env.APP_ORIGIN}/webhooks/plaid`,
          redirect_uri: `${c.env.APP_ORIGIN}/connect/oauth`,
          ...(accessToken
            ? { access_token: accessToken }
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
        const body = await c.req.json<ExchangeBody>();
        if (!body.public_token) return c.json({ error: "public_token is required" }, 400);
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
          if (item.status === "linking") kickLink(c, deps, config, item.itemId);
        const gathering = gatheringHistory(listed);
        if (gathering.length > 0)
          c.executionCtx.waitUntil(
            markHistoryReady(items, api, gathering, stamp).catch(() => undefined),
          );
        return c.json({ items: listed });
      }),
    )
    .delete("/items/:id", removeItem(deps))
    .post("/items/:id/remove", removeItem(deps))
    .post("/items/:id/discard", discardItem(deps))
    .post(
      "/items/:id/repaired",
      handle(deps, async (c, { vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const itemId = c.req.param("id") ?? "";
        if (!(await items.accessToken(itemId))) return c.json({ error: "Unknown item" }, 404);
        const now = clock(deps).toISOString();
        await items.setError(itemId, null, now);
        await items.requestSync(itemId, now);
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json({ ok: true });
      }),
    )
    .route("/", linkReviewRoutes(deps))
    .route("/", runRoutes(deps));
