import { todayIso } from "@finances/core";
import type { Context } from "hono";
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { ledgerFor, type PlaidConfig, type PlaidDeps, PlaidError, plaidConfig } from "./client.ts";
import { plaidItems } from "./items.ts";
import { institutionLogos } from "./logos.ts";
import { runPlaidSync } from "./source.ts";

type Ctx = Context<{ Bindings: Env }>;

const handle =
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

const PRODUCTS = {
  banking: { products: ["transactions"], transactions: { days_requested: 730 } },
  investments: { products: ["investments"] },
};

const linkItem = async (
  c: Ctx,
  { api, vault }: PlaidConfig,
  deps: PlaidDeps,
  publicToken: string,
  institutionName?: string,
) => {
  const res = await api<{ access_token: string; item_id: string }>("/item/public_token/exchange", {
    public_token: publicToken,
  });
  const now = (deps.now ?? (() => new Date()))().toISOString();
  await plaidItems(c.env.DB, vault).add(
    res.item_id,
    institutionName || "Unknown institution",
    res.access_token,
    now,
  );
  c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
  return res.item_id;
};

const removeItem = (deps: PlaidDeps) =>
  handle(deps, async (c, { api, vault }) => {
    const items = plaidItems(c.env.DB, vault);
    const itemId = c.req.param("id") ?? "";
    const accessToken = await items.accessToken(itemId);
    if (!accessToken) return c.json({ error: "Unknown item" }, 404);
    await api("/item/remove", { access_token: accessToken }).catch((e: unknown) => {
      if (!(e instanceof PlaidError && e.code === "ITEM_NOT_FOUND")) throw e;
    });
    const closedOn = todayIso((deps.now ?? (() => new Date()))(), c.env.APP_TIME_ZONE);
    await ledgerFor(deps, c.env.DB).closeAccounts(await items.accountIds(itemId), closedOn);
    await items.remove(itemId);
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
          client_name: "Finances",
          language: "en",
          country_codes: ["US"],
          user: { client_user_id: "owner" },
          webhook: `${c.env.APP_ORIGIN}/webhooks/plaid`,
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
        const body = await c.req.json<{ public_token?: string; institution_name?: string }>();
        if (!body.public_token) return c.json({ error: "public_token is required" }, 400);
        const itemId = await linkItem(c, config, deps, body.public_token, body.institution_name);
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
              itemId: await linkItem(c, config, deps, created.public_token, "Sandbox"),
            });
          })(c),
    )
    .get(
      "/items",
      handle(deps, async (c, { vault }) =>
        c.json({ items: await plaidItems(c.env.DB, vault).list() }),
      ),
    )
    .delete("/items/:id", removeItem(deps))
    .post("/items/:id/remove", removeItem(deps))
    .post(
      "/items/:id/repaired",
      handle(deps, async (c, { vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const itemId = c.req.param("id") ?? "";
        if (!(await items.accessToken(itemId))) return c.json({ error: "Unknown item" }, 404);
        const now = (deps.now ?? (() => new Date()))().toISOString();
        await items.setError(itemId, null, now);
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json({ ok: true });
      }),
    );
