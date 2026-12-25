import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { TOOLS } from "./registry.ts";

type Coverage = { tool: string } | { exempt: string };

const HANDSHAKE = { exempt: "Plaid Link handshake, connecting and disconnecting institutions" };
const CONSENT = { exempt: "Connection and consent management is a security boundary" };
const OPERATOR = { exempt: "Operator data, never served to agents" };
const WEBHOOK = { exempt: "Plaid calls this, not a user action" };
const DELETE_ALL = { exempt: "Deletes everything. Bank text reaches assistants, so none gets it" };

const PENDING_TOOLS: string[] = [];

const WRITE_ROUTES: Record<string, Coverage> = {
  "PUT /api/budget/:month": { tool: "set_plan" },
  "PUT /api/budget/:month/:categoryId": { tool: "set_plan" },
  "DELETE /api/budget/:month/:categoryId": { tool: "set_plan" },
  "PUT /api/budget-settings": { tool: "set_plan" },
  "PATCH /api/accounts/:id": { tool: "update_account" },
  "POST /api/transactions": { tool: "add_transaction" },
  "POST /api/accounts/:id/balance": { tool: "set_balance" },
  "POST /api/categories": { tool: "save_category" },
  "PATCH /api/categories/:id": { tool: "save_category" },
  "POST /api/categories/:id/merge": { tool: "merge_categories" },
  "POST /api/rules": { tool: "save_rule" },
  "PATCH /api/rules/:id": { tool: "save_rule" },
  "DELETE /api/rules/:id": { tool: "delete_item" },
  "PUT /api/rules/order": { tool: "reorder_rules" },
  "POST /api/rules/apply": { tool: "apply_rules" },
  "POST /api/rules/restore": { tool: "undo_change" },
  "POST /api/transfer-pairs": { tool: "link_transactions" },
  "DELETE /api/transfer-pairs/:id": { tool: "link_transactions" },
  "POST /api/payback-links": { tool: "link_transactions" },
  "DELETE /api/payback-links/:id": { tool: "link_transactions" },
  "POST /api/tags": { tool: "save_tag" },
  "PATCH /api/tags/:id": { tool: "save_tag" },
  "DELETE /api/tags/:id": { tool: "delete_item" },
  "PUT /api/transactions/:id/tags": { tool: "update_transactions" },
  "PATCH /api/transactions": { tool: "update_transactions" },
  "DELETE /api/transactions": { tool: "delete_transactions" },
  "PATCH /api/transactions/:id": { tool: "update_transactions" },
  "PUT /api/transactions/:id/split": { tool: "split_transaction" },
  "POST /api/saved-filters": { tool: "save_saved_filter" },
  "PATCH /api/saved-filters/:id": { tool: "save_saved_filter" },
  "DELETE /api/saved-filters/:id": { tool: "delete_item" },
  "PUT /api/view-settings": { tool: "set_preferences" },
  "PATCH /api/preferences": { tool: "set_preferences" },
  "PUT /api/recurring/decisions/:key": { tool: "decide" },
  "POST /api/recurring/bills": { tool: "set_bill" },
  "POST /api/schedule": { tool: "save_schedule_entry" },
  "PATCH /api/schedule/:id": { tool: "save_schedule_entry" },
  "POST /api/schedule/decide": { tool: "decide_schedule_entry" },
  "DELETE /api/schedule/:id": { tool: "delete_schedule_entry" },
  "POST /api/insights/:key/dismiss": { tool: "decide" },
  "POST /api/changes/:id/undo": { tool: "undo_change" },
  "POST /api/changes/sessions/:id/undo": { tool: "undo_change" },
  "POST /api/duplicates/merge": { tool: "merge_transactions" },
  "POST /api/plaid/sync": { tool: "sync_now" },
  "POST /api/changes/group/undo": { tool: "undo_change" },
  "POST /api/plaid/runs/:id/undo": { tool: "undo_sync_run" },
  "POST /api/plaid/items/:id/resume": { tool: "resume_connection" },
  "POST /api/plaid/items/:id/repaired": { tool: "mark_repaired" },
  "POST /api/plaid/link-token": HANDSHAKE,
  "POST /api/plaid/exchange": HANDSHAKE,
  "POST /api/plaid/sandbox-item": HANDSHAKE,
  "POST /api/plaid/items/:id/confirm": { tool: "decide_bank_matches" },
  "POST /api/plaid/items/:id/discard": { tool: "decide_bank_matches" },
  "POST /api/plaid/items/:id/remove": HANDSHAKE,
  "DELETE /api/plaid/items/:id": HANDSHAKE,
  "POST /api/connections/requests/:id": CONSENT,
  "PATCH /api/connections/:id": CONSENT,
  "DELETE /api/connections/:id": CONSENT,
  "POST /api/metrics": OPERATOR,
  "POST /api/data/delete": DELETE_ALL,
  "POST /webhooks/plaid": WEBHOOK,
};

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const appRoutes = () =>
  buildApp({ MONARCH_ENABLED: "true" } as Env)
    .routes.filter((r) => WRITE_METHODS.has(r.method))
    .map((r) => `${r.method} ${r.path}`);

const registered = new Set(TOOLS.map((t) => t.name));

describe("MCP parity with the web app", () => {
  it("covers every write route the app serves", () => {
    const uncovered = [...new Set(appRoutes())].filter((route) => !(route in WRITE_ROUTES));
    expect(uncovered, "Add each route to WRITE_ROUTES with a tool or an exemption").toEqual([]);
  });

  it("names only registered tools, or tools still being built", () => {
    const named = Object.values(WRITE_ROUTES).flatMap((c) => ("tool" in c ? [c.tool] : []));
    const unknown = [...new Set(named)].filter(
      (tool) => !registered.has(tool) && !PENDING_TOOLS.includes(tool),
    );
    expect(unknown).toEqual([]);
  });

  it("drops a tool from PENDING_TOOLS once it is registered", () => {
    expect(PENDING_TOOLS.filter((tool) => registered.has(tool))).toEqual([]);
  });

  it("keeps no entry for a route the app no longer serves", () => {
    const served = new Set(appRoutes());
    expect(Object.keys(WRITE_ROUTES).filter((route) => !served.has(route))).toEqual([]);
  });
});

describe("the schedule", () => {
  it("has a tool for every route", () => {
    const routes = buildApp({} as Env)
      .routes.filter((r) => r.path.startsWith("/api/schedule") && r.method !== "ALL")
      .map((r) => `${r.method} ${r.path}`);
    const covered: Record<string, string> = {
      "GET /api/schedule": "get_schedule",
      "POST /api/schedule": "save_schedule_entry",
      "PATCH /api/schedule/:id": "save_schedule_entry",
      "POST /api/schedule/decide": "decide_schedule_entry",
      "DELETE /api/schedule/:id": "delete_schedule_entry",
    };
    expect([...new Set(routes)].sort()).toEqual(Object.keys(covered).sort());
    expect(Object.values(covered).filter((tool) => !registered.has(tool))).toEqual([]);
  });
});
