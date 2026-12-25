import {
  deleteTransactions,
  type SourceName,
  splitTransaction,
  type TransactionPatch,
  todayIso,
  updateTransaction,
  updateTransactions,
} from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { scheduledSnapshot } from "../db/scheduled-snapshot.ts";
import { skippedNote, skipSplitCategories } from "../db/split-category-skip.ts";
import type { Env } from "../env.ts";
import { withMergedAccounts } from "../merged-accounts.ts";
import { boundedInt, objectList, plainObject, transactionCursor } from "../parse.ts";
import { changeRoutes } from "./changes.ts";
import { duplicateRoutes } from "./duplicates.ts";
import { ledgerAccountHistoryRoutes } from "./ledger-account-history.ts";
import { ledgerAddRoutes } from "./ledger-add.ts";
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
import { ledgerScheduleRoutes } from "./ledger-schedule.ts";
import { ledgerTotalRoutes } from "./ledger-total.ts";

const parseLimit = boundedInt({ min: 1, max: 500, fallback: 100 });

const parseOffset = boundedInt({ min: 0, max: 1_000_000, fallback: 0 });

const MAX_SNAPSHOT_DAYS = 731;
const FIRST_DATE = "0001-01-01";

const syncSources: SourceName[] = ["plaid"];

const appToday = (c: { env: unknown }) =>
  todayIso(new Date(), (c.env as Partial<Env> | undefined)?.APP_TIME_ZONE);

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
  app.route("/", ledgerAddRoutes(store, appToday));
  app.route("/", ledgerRecurringRoutes(store, appToday));
  app.route("/", ledgerRulesApplyRoutes(store));
  app.route("/", ledgerScheduleRoutes(store, appToday));
  app.route("/", ledgerTotalRoutes(store, appToday));
  app.route("/", changeRoutes(store));
  app.route("/", duplicateRoutes(store));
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
    const before = transactionCursor(c.req.query("before"));
    if (before === null) return bad("before must be a date and an id joined by |");
    const ledger = store();
    const named = [query.accountIds, query.exceptAccountIds];
    const accounts = named.some((ids) => ids?.length) ? await ledger.accounts() : [];
    const [accountIds, exceptAccountIds] = named.map(
      (ids) => ids?.length && withMergedAccounts(accounts, ids),
    );
    const rows = await ledger.transactions({
      ...query,
      ...(accountIds ? { accountIds } : {}),
      ...(exceptAccountIds ? { exceptAccountIds } : {}),
      limit,
      offset,
      ...(before ? { before } : {}),
    });
    return c.json(rows);
  });

  const refusal = (outcome: { code: string; message: string }) =>
    outcome.code === "invalid_input"
      ? bad(outcome.message)
      : outcome.code === "linked_row"
        ? Response.json({ error: outcome.message, code: outcome.code }, { status: 409 })
        : notFound("transaction");

  const editShapeError = ({ ids, set, updates }: Record<string, unknown>) => {
    if (ids !== undefined && !Array.isArray(ids)) return "ids must be a list";
    if (set !== undefined && !plainObject(set)) return "set must be an object";
    if (updates === undefined) return null;
    const rows = objectList(updates);
    if (!rows) return "updates must be a list of objects";
    return rows.every((r) => r.set === undefined || plainObject(r.set))
      ? null
      : "set must be an object";
  };

  const namesUnknownCategory = async (sets: TransactionPatch[]) => {
    for (const id of new Set(sets.map((set) => set.categoryId)))
      if (id && !(await store().categoryExists(id))) return true;
    return false;
  };
  const unknownCategory = () => bad("category not found");

  const namesUnknownTag = async (rows: { addTags?: string[] }[]) => {
    const added = rows.flatMap((r) => r.addTags ?? []);
    if (!added.length) return false;
    const known = new Set((await store().tags()).map((t) => t.id));
    return added.some((id) => !known.has(id));
  };

  app.patch("/transactions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = plainObject(body) ?? {};
    const shapeError = editShapeError(input);
    if (shapeError) return bad(shapeError);
    const { edit, skipped } = await skipSplitCategories(store(), input as Record<string, unknown>);
    if (!edit) return Response.json({ error: skippedNote(skipped), skipped }, { status: 400 });
    // Parsed first, so only a well formed edit of at most 500 rows is looked up.
    const parsed = updateTransactions.parse({ ...edit });
    if (parsed.ok) {
      const { set, updates } = parsed.value;
      if (await namesUnknownCategory(updates?.map((u) => u.set) ?? [set])) return unknownCategory();
      if (await namesUnknownTag(updates ?? [parsed.value]))
        return bad("tagIds must be existing tags");
    }
    const outcome = await store().run(updateTransactions, { ...edit, today: appToday(c) });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId, skipped }) : refusal(outcome);
  });

  app.delete("/transactions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const { ids, unlink } = (body ?? {}) as { ids?: unknown; unlink?: unknown };
    const ledger = store();
    const links = Array.isArray(ids) ? await ledger.transactionLinks(ids) : {};
    const outcome = await ledger.run(deleteTransactions, {
      ids,
      unlink,
      ...links,
    });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId }) : refusal(outcome);
  });

  app.patch("/transactions/:id", async (c) => {
    const set = await c.req.json().catch(() => null);
    const id = c.req.param("id");
    const parsed = updateTransaction.parse({ id, set });
    if (parsed.ok && (await namesUnknownCategory([parsed.value.set]))) return unknownCategory();
    const outcome = await store().run(updateTransaction, { id, set, today: appToday(c) });
    if (!outcome.ok && outcome.code === "invalid_input") return bad(outcome.message);
    return found(outcome.ok ? await store().transactionById(id) : null, "transaction");
  });

  app.put("/transactions/:id/split", async (c) => {
    const id = c.req.param("id");
    const ledger = store();
    const body = plainObject(await c.req.json().catch(() => null));
    if (!body) return bad("Body must be a JSON object");
    const lines = body.lines === undefined ? undefined : objectList(body.lines);
    if (lines === null) return bad("lines must be a list of objects");
    const row = await ledger.transactionById(id);
    if (!row) return notFound("transaction");
    const outcome = await ledger.run(splitTransaction, {
      id,
      account: row.accountId,
      ...(body.amountCents === undefined ? {} : { amount_cents: body.amountCents }),
      ...(lines
        ? {
            lines: lines.map((l) => ({
              category_id: l.categoryId ?? null,
              ...(l.amountCents === undefined ? {} : { amount_cents: l.amountCents }),
            })),
          }
        : {}),
    });
    if (outcome.ok) return c.json(await ledger.transactionById(id));
    const status = outcome.code === "not_found" ? 404 : 400;
    return Response.json(
      {
        error: outcome.message,
        code: outcome.code,
        ...(outcome.details && "difference_cents" in outcome.details
          ? { difference_cents: outcome.details.difference_cents }
          : {}),
      },
      { status },
    );
  });

  app.get("/snapshot", async (c) => {
    const from = c.req.query("from");
    const cap = from === undefined ? undefined : MAX_SNAPSHOT_DAYS;
    const range = parseRange(from ?? FIRST_DATE, c.req.query("to"), cap);
    if (!range) return bad("from and to must be YYYY-MM-DD, at most 731 days apart");
    return c.json({
      ...(await scheduledSnapshot(store(), range.from, range.to)),
      recurring: [],
    });
  });

  app.get("/net-worth", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"));
    if (!range) return bad("from and to must be YYYY-MM-DD with from <= to");
    const asked = c.req.query("backfill");
    const opts = {
      backfill: asked === "saved" ? (await store().preferences()).netWorthBackfill : asked === "1",
      perAccount: c.req.query("accounts") === "1",
    };
    return c.json(await store().netWorth(range.from, range.to, opts));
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
