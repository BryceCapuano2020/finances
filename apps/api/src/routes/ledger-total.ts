import {
  filterTransactions,
  historyStart,
  type IsoDate,
  listedRows,
  listTotal,
  pinUnposted,
  reviewQueueIds,
  rowTitle,
  wantedCategoryIds,
  withoutTransactions,
} from "@finances/core";
import { type Context, Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { scheduledSnapshot } from "../db/scheduled-snapshot.ts";
import { withMergedAccounts } from "../merged-accounts.ts";
import { parseSearchParams, searchRefusal } from "./ledger-input-daily.ts";
import { badRequest } from "./ledger-respond.ts";

export const ledgerTotalRoutes = (
  store: () => OverridableLedger,
  today: (c: Context) => IsoDate,
) => {
  const app = new Hono();

  app.get("/transactions/total", async (c) => {
    const params = new URL(c.req.url).searchParams;
    const asked = parseSearchParams(params);
    if (!asked) return badRequest(searchRefusal(params));
    const ledger = store();
    const accounts = await ledger.accounts();
    const merged = (key: "accountIds" | "exceptAccountIds") => {
      const ids = asked[key];
      return ids?.length ? { [key]: withMergedAccounts(accounts, ids) } : {};
    };
    const query = {
      ...asked,
      to: asked.to ?? today(c),
      ...merged("accountIds"),
      ...merged("exceptAccountIds"),
    };
    const gone = new Set(params.getAll("without"));
    const found = (await ledger.transactions(query)).filter((t) => !gone.has(t.id));
    const dates = [today(c), ...found.map((t) => t.date)].sort();
    const loaded = await scheduledSnapshot(
      ledger,
      historyStart(dates[0] ?? today(c)),
      dates.at(-1) ?? today(c),
    );
    const snapshot = pinUnposted(withoutTransactions(loaded, gone));
    const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
    const rows = filterTransactions(listedRows(snapshot, found), query, snapshot.categories, {
      titleOf: (t) => rowTitle(t, institutions.get(t.accountId)).title,
      reviewQueueIds: new Set(reviewQueueIds(snapshot).keys()),
    });
    const scope = {
      categoryIds: wantedCategoryIds(query, snapshot.categories),
      direction: query.direction,
      grouped: params.get("grouped") === "1",
    };
    return c.json(listTotal(snapshot, rows, scope, { whole: params.get("cents") !== "1" }));
  });

  return app;
};
