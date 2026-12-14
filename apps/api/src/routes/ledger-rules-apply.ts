import {
  addDays,
  applyRule,
  type ChangeActor,
  categorize,
  type Rule,
  type Transaction,
  todayIso,
} from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import type { TransactionState } from "../db/ledger-rule-restore.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

const WINDOW_DAYS = 730;

const stateOf = (t: Transaction): TransactionState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: t.merchant,
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

const ruleActor = (rule: Rule | undefined): ChangeActor => ({
  kind: "rule",
  ruleId: rule?.id ?? "all",
  name: rule
    ? (rule.criteria.merchant?.value ?? rule.criteria.statementContains ?? "Rule")
    : "All rules",
});

const isState = (v: unknown): v is TransactionState => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.merchant === "string" &&
    (r.categoryId === null || typeof r.categoryId === "string") &&
    (r.tagIds === undefined ||
      (Array.isArray(r.tagIds) && r.tagIds.every((x) => typeof x === "string"))) &&
    (r.countAsSpending === undefined || typeof r.countAsSpending === "boolean")
  );
};

export const ledgerRulesApplyRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.post("/rules/apply", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      today?: unknown;
      ruleId?: unknown;
    } | null;
    const today =
      typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
        ? body.today
        : todayIso(new Date(), "UTC");
    const ledger = store();
    const snapshot = await ledger.snapshot(addDays(today, -WINDOW_DAYS), today);
    const saved =
      typeof body?.ruleId === "string"
        ? snapshot.rules.find((r) => r.id === body.ruleId)
        : undefined;
    if (typeof body?.ruleId === "string" && !saved) return notFound("rule");
    const changed = saved ? applyRule(snapshot, saved) : categorize(snapshot);
    const ids = new Set(changed.map((t) => t.id));
    await ledger.applyRuleChanges(changed, ruleActor(saved));
    return c.json({
      before: snapshot.transactions.filter((t) => ids.has(t.id)).map(stateOf),
      after: changed.map(stateOf),
    });
  });

  app.post("/rules/restore", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { rows?: unknown } | null;
    if (!Array.isArray(body?.rows) || !body.rows.every(isState))
      return badRequest("rows must list transaction states");
    await store().restoreStates(body.rows);
    return c.json({ ok: true });
  });

  return app;
};
