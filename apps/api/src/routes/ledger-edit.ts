import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import {
  parseCategoryPatch,
  parseGoalPatch,
  parseMonth,
  parseNewCategory,
  parseNewGoal,
  parseNewRule,
  parsePlannedCents,
  parseRuleOrder,
  parseRulePatch,
} from "./ledger-input.ts";

export const ledgerEditRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();
  const bad = (message: string) => Response.json({ error: message }, { status: 400 });
  const found = <T>(entity: T | null, name: string) =>
    entity === null
      ? Response.json({ error: `${name} not found` }, { status: 404 })
      : Response.json(entity);
  const deleted = (ok: boolean, name: string) =>
    ok
      ? Response.json({ ok: true })
      : Response.json({ error: `${name} not found` }, { status: 404 });
  const readBody = (c: { req: { json(): Promise<unknown> } }) => c.req.json().catch(() => null);

  app.put("/budget/:month/:categoryId", async (c) => {
    const month = parseMonth(c.req.param("month"));
    const plannedCents = parsePlannedCents(await readBody(c));
    if (!month) return bad("month must be YYYY-MM");
    if (plannedCents === null) return bad("plannedCents must be a non-negative integer");
    return found(
      await store().setBudgetLine(month, c.req.param("categoryId"), plannedCents),
      "category",
    );
  });

  app.delete("/budget/:month/:categoryId", async (c) => {
    const month = parseMonth(c.req.param("month"));
    if (!month) return bad("month must be YYYY-MM");
    return deleted(await store().deleteBudgetLine(month, c.req.param("categoryId")), "budget line");
  });

  app.post("/categories", async (c) => {
    const input = parseNewCategory(await readBody(c));
    if (!input) return bad("body needs name, group and kind, plus optional category fields");
    return Response.json(await store().createCategory(input), { status: 201 });
  });

  app.patch("/categories/:id", async (c) => {
    const patch = parseCategoryPatch(await readBody(c));
    if (!patch) return bad("body must set at least one category field");
    return found(await store().updateCategory(c.req.param("id"), patch), "category");
  });

  app.post("/goals", async (c) => {
    const input = parseNewGoal(await readBody(c));
    if (!input) return bad("body needs name and targetCents, plus optional goal fields");
    return Response.json(await store().createGoal(input), { status: 201 });
  });

  app.patch("/goals/:id", async (c) => {
    const patch = parseGoalPatch(await readBody(c));
    if (!patch) return bad("body must set at least one goal field");
    return found(await store().updateGoal(c.req.param("id"), patch), "goal");
  });

  app.delete("/goals/:id", async (c) =>
    deleted(await store().deleteGoal(c.req.param("id")), "goal"),
  );

  app.get("/rules", async (c) => c.json(await store().rules()));

  app.post("/rules", async (c) => {
    const input = parseNewRule(await readBody(c));
    if (!input) return bad("body needs valid criteria and actions");
    return Response.json(await store().createRule(input), { status: 201 });
  });

  app.put("/rules/order", async (c) => {
    const ids = parseRuleOrder(await readBody(c));
    if (!ids || !(await store().reorderRules(ids))) return bad("ids must list every rule once");
    return c.json(await store().rules());
  });

  app.patch("/rules/:id", async (c) => {
    const patch = parseRulePatch(await readBody(c));
    if (!patch) return bad("body must set criteria or actions");
    return found(await store().updateRule(c.req.param("id"), patch), "rule");
  });

  app.delete("/rules/:id", async (c) =>
    deleted(await store().deleteRule(c.req.param("id")), "rule"),
  );

  return app;
};
