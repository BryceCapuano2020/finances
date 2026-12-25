import { type RuleActions, ruleCriteriaIssue, setPlan, todayIso } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import {
  closeUnlisted,
  isClose,
  isPart,
  isSourceChange,
  keepByStatement,
  replaceByPart,
} from "./account-source.ts";
import {
  parseAccountPatch,
  parseCategoryPatch,
  parseMonth,
  parseNewCategory,
  parseNewRule,
  parsePlanLines,
  parsePlannedCents,
  parseRuleOrder,
  parseRulePatch,
} from "./ledger-input.ts";
import { badRequest, found, removed } from "./ledger-respond.ts";

export const ledgerEditRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();
  const readBody = (c: { req: { json(): Promise<unknown> } }) => c.req.json().catch(() => null);

  const knownActions = async ({ setCategoryId, paybackCategoryId }: RuleActions) => {
    for (const id of [setCategoryId, paybackCategoryId])
      if (id !== undefined && !(await store().categoryExists(id))) return false;
    return true;
  };

  app.put("/budget/:month", async (c) => {
    const month = parseMonth(c.req.param("month"));
    const lines = parsePlanLines(await readBody(c));
    if (!month) return badRequest("month must be YYYY-MM");
    if (!lines?.length) return badRequest("body needs lines of categoryId and plannedCents");
    const outcome = await store().run(setPlan, { month, lines });
    return outcome.ok ? c.json({ ok: true }) : badRequest(outcome.message);
  });

  app.put("/budget/:month/:categoryId", async (c) => {
    const month = parseMonth(c.req.param("month"));
    const plannedCents = parsePlannedCents(await readBody(c));
    if (!month) return badRequest("month must be YYYY-MM");
    if (plannedCents === null) return badRequest("plannedCents must be a non-negative integer");
    return found(
      await store().setBudgetLine(month, c.req.param("categoryId"), plannedCents),
      "category",
    );
  });

  app.delete("/budget/:month/:categoryId", async (c) => {
    const month = parseMonth(c.req.param("month"));
    if (!month) return badRequest("month must be YYYY-MM");
    return removed(await store().deleteBudgetLine(month, c.req.param("categoryId")), "budget line");
  });

  app.patch("/accounts/:id", async (c) => {
    const body = await readBody(c);
    if (isSourceChange(body)) return keepByStatement(store(), c.req.param("id"), body);
    const { APP_TIME_ZONE } = (c.env ?? {}) as { APP_TIME_ZONE?: string };
    const today = todayIso(new Date(), APP_TIME_ZONE);
    if (isPart(body)) return replaceByPart(store(), c.req.param("id"), body, today);
    if (isClose(body)) {
      return closeUnlisted(store(), c.req.param("id"), body, today);
    }
    const patch = parseAccountPatch(body);
    if (!patch) return badRequest("body must set userName or hidden");
    return found(await store().updateAccount(c.req.param("id"), patch), "account");
  });

  app.post("/categories", async (c) => {
    const input = parseNewCategory(await readBody(c));
    if (!input) return badRequest("body needs name, group and kind, plus optional category fields");
    return Response.json(await store().createCategory(input), { status: 201 });
  });

  app.patch("/categories/:id", async (c) => {
    const patch = parseCategoryPatch(await readBody(c));
    if (!patch) return badRequest("body must set at least one category field");
    return found(await store().updateCategory(c.req.param("id"), patch), "category");
  });

  app.get("/rules", async (c) => c.json(await store().rules()));

  app.post("/rules", async (c) => {
    const input = parseNewRule(await readBody(c));
    if (!input) return badRequest("body needs valid criteria and actions");
    const issue = ruleCriteriaIssue(input.criteria);
    if (issue) return badRequest(issue);
    if (!(await knownActions(input.actions)))
      return badRequest("category must be an existing category");
    return Response.json(await store().createRule(input), { status: 201 });
  });

  app.put("/rules/order", async (c) => {
    const ids = parseRuleOrder(await readBody(c));
    if (!ids || !(await store().reorderRules(ids)))
      return badRequest("ids must list every rule once");
    return c.json(await store().rules());
  });

  app.patch("/rules/:id", async (c) => {
    const patch = parseRulePatch(await readBody(c));
    if (!patch) return badRequest("body must set non-empty criteria or actions");
    const issue = patch.criteria && ruleCriteriaIssue(patch.criteria);
    if (issue) return badRequest(issue);
    if (patch.actions && !(await knownActions(patch.actions))) {
      return badRequest("category must be an existing category");
    }
    return found(await store().updateRule(c.req.param("id"), patch), "rule");
  });

  app.delete("/rules/:id", async (c) =>
    removed(await store().deleteRule(c.req.param("id")), "rule"),
  );

  return app;
};
