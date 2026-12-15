import {
  deleteTransactions,
  type SourceName,
  updateTransaction,
  updateTransactions,
} from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { boundedInt } from "../parse.ts";
import { changeRoutes } from "./changes.ts";
import { ledgerAccountHistoryRoutes } from "./ledger-account-history.ts";
import { ledgerCategoryMergeRoutes } from "./ledger-category-merge.ts";
import { ledgerDailyRoutes } from "./ledger-daily.ts";
import { ledgerEditRoutes } from "./ledger-edit.ts";
import { parseRange } from "./ledger-input.ts";
import { parseSearchParams } from "./ledger-input-daily.ts";
import { ledgerInvestmentRoutes } from "./ledger-investments.ts";
import { ledgerPreferenceRoutes } from "./ledger-preferences.ts";
import { ledgerRecurringRoutes } from "./ledger-recurring.ts";
import { badRequest, found, notFound } from "./ledger-respond.ts";
import { ledgerRulesApplyRoutes } from "./ledger-rules-apply.ts";

const parseLimit = boundedInt({ min: 1, max: 500, fallback: 100 });

const parseOffset = boundedInt({ min: 0, max: 1_000_000, fallback: 0 });

const MAX_SNAPSHOT_DAYS = 731;

const syncSources: SourceName[] = ["plaid"];

export const ledgerRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();
  const bad = badRequest;

  app.onError((error) => {
    console.error(error);
    return Response.json({ error: "internal error" }, { status: 500 });
  });

  app.route("/", ledgerEditRoutes(store));
  app.route("/", ledgerAccountHistoryRoutes(store));
  app.route("/", ledgerCategoryMergeRoutes(store));
  app.route("/", ledgerDailyRoutes(store));
  app.route("/", ledgerInvestmentRoutes(store));
  app.route("/", ledgerRecurringRoutes(store));
  app.route("/", ledgerRulesApplyRoutes(store));
  app.route("/", changeRoutes(store));
  app.route("/", ledgerPreferenceRoutes(store));

  app.get("/accounts", async (c) => c.json(await store().accounts()));

  app.get("/transactions", async (c) => {
    const query = parseSearchParams(new URL(c.req.url).searchParams);
    if (!query)
      return bad("invalid search filters: dates need both from and to, amounts are integers");
    const limit = parseLimit(c.req.query("limit"));
    if (limit === null) return bad("limit must be an integer from 1 to 500");
    const offset = parseOffset(c.req.query("offset"));
    if (offset === null) return bad("offset must be an integer from 0 to 1000000");
    return c.json(await store().transactions({ ...query, limit, offset }));
  });

  const refusal = (outcome: { code: string; message: string }) =>
    outcome.code === "invalid_input"
      ? bad(outcome.message)
      : outcome.code === "bank_row" || outcome.code === "linked_row"
        ? Response.json({ error: outcome.message, code: outcome.code }, { status: 409 })
        : notFound("transaction");

  app.patch("/transactions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = typeof body === "object" && body !== null ? body : {};
    const { updates } = input as { updates?: { account?: unknown }[] };
    const moves = "account" in input || (Array.isArray(updates) && updates.some((u) => u?.account));
    const outcome = await store().run(updateTransactions, {
      ...input,
      feeds: moves ? await store().liveFeeds() : [],
    });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId }) : refusal(outcome);
  });

  app.delete("/transactions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const { ids, unlink } = (body ?? {}) as { ids?: unknown; unlink?: unknown };
    const ledger = store();
    const links = Array.isArray(ids) ? await ledger.transactionLinks(ids) : {};
    const outcome = await ledger.run(deleteTransactions, {
      ids,
      unlink,
      feeds: await ledger.liveFeeds(),
      ...links,
    });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId }) : refusal(outcome);
  });

  app.patch("/transactions/:id", async (c) => {
    const set = await c.req.json().catch(() => null);
    const id = c.req.param("id");
    const outcome = await store().run(updateTransaction, { id, set });
    if (!outcome.ok && outcome.code === "invalid_input") return bad(outcome.message);
    return found(outcome.ok ? await store().transactionById(id) : null, "transaction");
  });

  app.get("/snapshot", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"), MAX_SNAPSHOT_DAYS);
    if (!range) return bad("from and to must be YYYY-MM-DD, at most 731 days apart");
    return c.json(await store().snapshot(range.from, range.to));
  });

  app.get("/net-worth", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"));
    if (!range) return bad("from and to must be YYYY-MM-DD with from <= to");
    return c.json(
      await store().netWorth(range.from, range.to, { backfill: c.req.query("backfill") === "1" }),
    );
  });

  app.get("/insights", async (c) => c.json(await store().insights()));

  app.post("/insights/:key/dismiss", async (c) =>
    (await store().dismissInsight(c.req.param("key"))) ? c.json({ ok: true }) : notFound("insight"),
  );

  app.get("/sync-status", async (c) => {
    const ledger = store();
    const runs = await Promise.all(syncSources.map((s) => ledger.lastSync(s)));
    return c.json(Object.fromEntries(syncSources.map((s, i) => [s, runs[i]])));
  });

  return app;
};
