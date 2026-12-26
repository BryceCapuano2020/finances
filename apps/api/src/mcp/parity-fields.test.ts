import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { argsSchema } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { BODIES } from "../../test/mcp/route-bodies.ts";
import { probe, served } from "../../test/mcp/route-probe.ts";
import { isWrite, type ToolDef } from "./contract.ts";
import { TOOLS } from "./registry.ts";
import { writeInput } from "./shapes.ts";

type Coverage =
  | { exempt: string }
  | { tool: string | string[]; as?: Record<string, string>; not?: Record<string, string> };

const HANDSHAKE = "Linking and removing a bank stay with the owner";
const CONSENT = "Consent of assistants stays with the owner";
const OPERATOR = "Operator data is never served to assistants";
const SERVER = "The server sets it";
const DELETE_ALL = "Deletes everything. Bank text reaches assistants, so none gets it";

const LINK_STATE = "list_connections gives the status a started match moves through";

const snake = (path: string) => path.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const FILTER = {
  "query.accountIds": "query.account",
  "query.categoryIds": "query.category",
  "query.tagIds": "query.tag",
  "query.exceptAccountIds": "query.except_account",
  "query.exceptCategoryIds": "query.except_category",
  "query.exceptTagIds": "query.except_tag",
};

const CADENCE = (at: string) =>
  Object.fromEntries(
    ["day", "days", "every", "interval"].map((k) => [`${at}cadence.${k}`, `${at}cadence`]),
  );

const ROUTES: Record<string, Coverage> = {
  "GET /health": { exempt: "Uptime check, operator data" },
  "GET /oauth/authorize": { exempt: CONSENT },
  "GET /api/connections": { exempt: CONSENT },
  "GET /api/connections/requests/:id": { exempt: CONSENT },
  "POST /api/connections/requests/:id": { exempt: CONSENT },
  "PATCH /api/connections/:id": { exempt: CONSENT },
  "DELETE /api/connections/:id": { exempt: CONSENT },
  "POST /api/metrics": { exempt: OPERATOR },
  "GET /api/data/erase": { exempt: DELETE_ALL },
  "POST /api/data/delete": { exempt: DELETE_ALL },
  "POST /webhooks/plaid": { exempt: "Plaid calls this, not the owner" },
  "GET /auth/monarch/start": { exempt: HANDSHAKE },
  "GET /auth/monarch/callback": { exempt: HANDSHAKE },
  "GET /api/plaid/logos": { exempt: "Bank logos, an image the screen draws" },
  "POST /api/plaid/link-token": { exempt: HANDSHAKE },
  "POST /api/plaid/exchange": { exempt: HANDSHAKE },
  "POST /api/plaid/sandbox-item": { exempt: HANDSHAKE },
  "DELETE /api/plaid/items/:id": { exempt: HANDSHAKE },
  "POST /api/plaid/items/:id/remove": { exempt: HANDSHAKE },
  "GET /api/plaid/items/:id/preview": { tool: "get_bank_matches" },
  "GET /api/plaid/items/:id/link": { exempt: LINK_STATE },
  "POST /api/plaid/items/:id/confirm": {
    tool: "decide_bank_matches",
    as: { likelyAccepted: "likely_accepted" },
  },
  "POST /api/plaid/items/:id/discard": { tool: "decide_bank_matches" },

  "GET /api/plaid/items": { tool: "list_connections" },
  "POST /api/plaid/sync": { tool: "sync_now" },
  "GET /api/plaid/runs/:id/undo": { tool: "undo_sync_run" },
  "POST /api/plaid/runs/:id/undo": { tool: "undo_sync_run" },
  "POST /api/plaid/items/:id/resume": { tool: "resume_connection" },
  "POST /api/plaid/items/:id/repaired": { tool: "mark_repaired" },

  "GET /api/data/export.json": { tool: "export_data" },
  "GET /api/data/transactions.csv": { tool: "export_data" },

  "GET /api/accounts": { tool: "list_accounts" },
  "PATCH /api/accounts/:id": { tool: "update_account", as: { userName: "name" } },
  "GET /api/account-history": { tool: "get_net_worth" },
  "GET /api/net-worth": {
    tool: "get_net_worth",
    not: {
      backfill: "Follows the netWorthBackfill preference, set with set_preferences",
      accounts: "Per account balances come from the account argument",
    },
  },
  "GET /api/investments/performance": { tool: "get_investments" },

  "GET /api/transactions": {
    tool: "search_transactions",
    as: {
      accountId: "account",
      categoryId: "category",
      exceptAccountId: "except_account",
      exceptCategoryId: "except_category",
      exceptTagId: "except_tag",
      merchant: "merchants",
      exceptMerchant: "except_merchants",
      tagId: "tag",
      minCents: "amount.min_cents",
      maxCents: "amount.max_cents",
      before: "cursor",
      offset: "cursor",
    },
  },
  "GET /api/transactions/total": {
    tool: "search_transactions",
    as: {
      accountId: "account",
      categoryId: "category",
      tagId: "tag",
      exceptAccountId: "except_account",
      exceptCategoryId: "except_category",
      exceptTagId: "except_tag",
      merchant: "merchants",
      exceptMerchant: "except_merchants",
      minCents: "amount.min_cents",
      maxCents: "amount.max_cents",
    },
    not: {
      grouped: "Screen layout: whether the headings or the rows are added up",
      cents: "Screen preference for whole dollars; the tool answers in exact cents",
      without: "Rows the screen has hidden while their delete can still be undone",
    },
  },
  "POST /api/transactions": {
    tool: "add_transaction",
    as: { account_id: "account", category_id: "category", id: "idempotency_key" },
  },
  "POST /api/accounts/:id/balance": { tool: "set_balance", as: { id: "idempotency_key" } },
  "PATCH /api/transactions": {
    tool: "update_transactions",
    as: {
      account: "set.account",
      addTags: "set.add_tags",
      removeTags: "set.remove_tags",
      "updates[].account": "updates[].set.account",
      "updates[].addTags": "updates[].set.add_tags",
      "updates[].removeTags": "updates[].set.remove_tags",
      "updates[].set.categoryId": "updates[].set.category",
      "updates[].set.countAsSpending": "updates[].set.counts_as_spending",
    },
    not: {
      "updates[].set.categoryFromUser": "Only Review's Undo sends it, and undo_change covers that",
    },
  },
  "PATCH /api/transactions/:id": {
    tool: "update_transactions",
    as: {
      categoryId: "set.category",
      countAsSpending: "set.counts_as_spending",
      date: "set.date",
      merchant: "set.merchant",
      notes: "set.notes",
      reviewed: "set.reviewed",
    },
    not: { categoryFromUser: "Only Review's Undo sends it, and undo_change covers that" },
  },
  "DELETE /api/transactions": { tool: "delete_transactions" },
  "PUT /api/transactions/:id/split": { tool: "split_transaction" },
  "PUT /api/transactions/:id/tags": {
    tool: "update_transactions",
    as: { tagIds: "set.add_tags" },
  },

  "GET /api/tags": { tool: "get_reference" },
  "POST /api/tags": { tool: "save_tag" },
  "PATCH /api/tags/:id": { tool: "save_tag" },
  "DELETE /api/tags/:id": { tool: "delete_item" },
  "POST /api/categories": { tool: "save_category" },
  "PATCH /api/categories/:id": { tool: "save_category" },
  "POST /api/categories/:id/merge": { tool: "merge_categories", as: { intoId: "into" } },
  "GET /api/rules": { tool: "get_reference" },
  "POST /api/rules": { tool: "save_rule" },
  "PATCH /api/rules/:id": { tool: "save_rule" },
  "DELETE /api/rules/:id": { tool: "delete_item" },
  "PUT /api/rules/order": { tool: "reorder_rules", as: { ids: "order" } },
  "POST /api/rules/apply": {
    tool: "apply_rules",
    as: { ruleId: "rule" },
    not: { today: SERVER },
  },
  "POST /api/rules/restore": {
    tool: "undo_change",
    not: Object.fromEntries(
      [
        "rows",
        "rows[].id",
        "rows[].categoryId",
        "rows[].merchant",
        "rows[].tagIds",
        "rows[].countAsSpending",
      ].map((field) => [field, "The app's Undo of a rule run; undo_change takes the change id"]),
    ),
  },
  "GET /api/saved-filters": { tool: "get_reference" },
  "POST /api/saved-filters": { tool: "save_saved_filter", as: FILTER },
  "PATCH /api/saved-filters/:id": { tool: "save_saved_filter", as: FILTER },
  "DELETE /api/saved-filters/:id": { tool: "delete_item" },
  "POST /api/transfer-pairs": { tool: "link_transactions" },
  "DELETE /api/transfer-pairs/:id": { tool: "link_transactions" },
  "POST /api/payback-links": { tool: "link_transactions" },
  "DELETE /api/payback-links/:id": { tool: "link_transactions" },

  "GET /api/budget-settings": { tool: "get_plan" },
  "PUT /api/budget-settings": {
    tool: "set_plan",
    as: { "sinkingFunds[].categoryId": "sinking_funds[].category" },
    not: { bufferTargetCents: "No screen reads or sends it" },
  },
  "PUT /api/budget/:month": {
    tool: "set_plan",
    as: { "lines[].categoryId": "lines[].category" },
  },
  "PUT /api/budget/:month/:categoryId": {
    tool: "set_plan",
    as: { plannedCents: "lines[].planned_cents" },
  },
  "DELETE /api/budget/:month/:categoryId": { tool: "set_plan" },

  "GET /api/preferences": { tool: "get_reference" },
  "PATCH /api/preferences": { tool: "set_preferences" },
  "PUT /api/view-settings": {
    tool: "set_preferences",
    as: { compareTo: "values", spendingChart: "values" },
  },

  "GET /api/recurring/decisions": { tool: "get_recurring" },
  "PUT /api/recurring/decisions/:key": { tool: "decide", as: { decision: "recurring.decision" } },
  "POST /api/recurring/bills": { tool: "set_bill" },
  "GET /api/schedule": { tool: "get_schedule" },
  "POST /api/schedule": { tool: "save_schedule_entry", as: CADENCE("entries[].") },
  "PATCH /api/schedule/:id": {
    tool: "save_schedule_entry",
    as: {
      ...Object.fromEntries(
        ["day", "days", "every", "interval"].map((k) => [`cadence.${k}`, "entries[].cadence"]),
      ),
      ...Object.fromEntries(
        [
          "accountId",
          "addPayees",
          "amountCents",
          "amountFrom",
          "amountVaries",
          "anchor",
          "cadence",
          "categoryId",
          "endsOn",
          "kind",
          "name",
          "payees",
        ].map((field) => [field, `entries[].${snake(field)}`]),
      ),
    },
  },
  "POST /api/schedule/decide": { tool: "decide_schedule_entry" },
  "DELETE /api/schedule/:id": { tool: "delete_schedule_entry" },

  "GET /api/snapshot": {
    tool: ["get_overview", "search_transactions", "get_spending", "get_cash_flow"],
  },
  "GET /api/insights": { tool: "get_overview" },
  "POST /api/insights/:key/dismiss": { tool: "decide" },
  "GET /api/sync-status": { tool: "get_overview" },
  "GET /api/changes": {
    tool: "list_changes",
    as: { before: "cursor", id: "object_id" },
  },
  "POST /api/changes/:id/undo": { tool: "undo_change", as: { dryRun: "dry_run" } },
  "POST /api/changes/group/undo": { tool: "undo_change", as: { ids: "change_ids" } },
  "POST /api/changes/sessions/:id/undo": { tool: "undo_change" },
  "GET /api/duplicates": { tool: "find_duplicates" },
  "POST /api/duplicates/merge": {
    tool: "merge_transactions",
    as: { "pairs[].keepId": "pairs[].keep_id", "pairs[].removeId": "pairs[].remove_id" },
  },
};

const STORAGE: Record<string, string> = {
  "finances-backfill": "The old choice, moved to the netWorthBackfill preference and removed",
  "cashflow-view": "Which columns this tab shows, no figure changes",
  "cashflow:": "Opened rows and sorting on this tab",
  "finances-demo-edits": "Demo data only",
  "finances-reloaded": "Stops a reload loop",
  pendingReplace: "Finishes a URL write after a reload",
  "ingot-plaid-link": "Returns from the bank sign in",
  "ingot-session": "Groups telemetry events",
  idx: "Position in the browser history",
};

type Node = { properties?: Record<string, Node>; items?: Node; anyOf?: Node[] };

const child = (node: Node | undefined, key: string): Node | undefined => {
  const list = key.endsWith("[]");
  const found = [node, ...(node?.anyOf ?? [])]
    .map((n) => n?.properties?.[list ? key.slice(0, -2) : key])
    .find(Boolean);
  return list ? found?.items : found;
};

const inputOf = (tool: ToolDef) =>
  argsSchema(isWrite(tool) ? writeInput(tool.input) : tool.input) as Node;

const takes = (names: string[], path: string) =>
  names.some((name) => {
    const tool = TOOLS.find((t) => t.name === name);
    return !!tool && path.split(".").reduce<Node | undefined>(child, inputOf(tool));
  });

describe("MCP parity with every route", () => {
  it("has a tool or a written exemption for each route the app serves", () => {
    expect(served().filter((route) => !(route in ROUTES))).toEqual([]);
    expect(Object.keys(ROUTES).filter((route) => !served().includes(route))).toEqual([]);
    const tools = Object.values(ROUTES).flatMap((c) => ("tool" in c ? [c.tool].flat() : []));
    expect(tools.filter((name) => !TOOLS.some((t) => t.name === name))).toEqual([]);
  });

  it("can set every field and query parameter a covered route reads", async () => {
    const missing: string[] = [];
    for (const [route, coverage] of Object.entries(ROUTES)) {
      if (!("tool" in coverage) || route.includes("/api/plaid/")) continue;
      const { fields, query } = await probe(route, BODIES[route]);
      const read = [...fields, ...query];
      for (const field of read) {
        if (coverage.not?.[field]) continue;
        if (!takes([coverage.tool].flat(), coverage.as?.[field] ?? snake(field)))
          missing.push(`${route} ${field}`);
      }
      for (const field of Object.keys(coverage.not ?? {}))
        if (!read.includes(field)) missing.push(`${route} no longer reads ${field}`);
    }
    expect(missing, "Add a tool argument, or an exemption with a reason").toEqual([]);
  }, 60_000);

  it("lists every key the web app keeps only in the browser", () => {
    const root = join(import.meta.dirname, "../../../web/src");
    const keys = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => readFileSync(join(root, file), "utf8"))
      .filter((source) => /\b(localStorage|sessionStorage|Storage)\b/.test(source))
      .flatMap((source) => [
        ...source.matchAll(
          /const \w*(?:KEY|PREFIX)\b *= *"([^"]+)"|(?:get|set)Item\(\s*"([^"]+)"/g,
        ),
      ])
      .map((match) => match[1] ?? match[2] ?? "");
    expect([...new Set(keys)].sort()).toEqual(Object.keys(STORAGE).sort());
  });
});
