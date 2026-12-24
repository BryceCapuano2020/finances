import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { emptyDraft } from "./draft.ts";
import { ruleViews } from "./index.ts";

type Shown = Record<string, any>;

const context = { snapshot: demoSnapshot(), today: DEMO_TODAY };
const list = () => ruleViews.ruleList?.(context) as Shown;
const editor = (params: object) =>
  ruleViews.ruleEditor?.(context, params as Record<string, unknown>) as Shown;
const all = () => [...list().rows, ...list().unused] as Shown[];
const byId = (id: string) => all().find((r) => r.id === id) as Shown;

describe("rule list", () => {
  it("numbers rules in order and marks duplicates", () => {
    expect(all()).toHaveLength(context.snapshot.rules.length);
    expect(byId("rule1").number).toBe("1");
    expect(byId("rule1b").status).toBe("Duplicate of 1");
  });

  it("groups the rules that match nothing", () => {
    const { unused, unusedTitle } = list();
    expect(unused.length).toBeGreaterThan(0);
    expect(unusedTitle).toBe(`Unused ${unused.length}`);
  });

  it("says each condition and action of a rule", () => {
    const rules = [
      {
        id: "r1",
        criteria: {
          statementContains: "POS",
          amount: { op: "between" as const, cents: 2000, toCents: 2550 },
          accountIds: ["checking"],
        },
        actions: {},
      },
    ];
    const made = { ...context, snapshot: { ...context.snapshot, rules } };
    const shown = ruleViews.ruleList?.(made) as Shown;
    const row = shown.unused[0] as Shown;
    expect(row.title).toBe("statement POS");
    expect(row.conditions[0]).toBe("and $20 to $25.50");
    expect(row.conditions).toHaveLength(2);
    expect(row.notes).toEqual(["No actions"]);
  });

  it("says when there are none", () => {
    const empty = { ...context, snapshot: { ...context.snapshot, rules: [] } };
    expect(ruleViews.ruleList?.(empty)).toMatchObject({ empty: "No rules", unusedTitle: null });
  });
});

describe("rule editor", () => {
  it("opens a rule with its live matches", () => {
    const view = editor({ id: "rule1" });
    expect(view.title).toBe("Edit rule");
    expect(view.draft.merchant).toBe("Harbor Ramen");
    expect(view.shown).toEqual(["category"]);
    expect(view.valid).toBe(true);
    expect(view.matches.rows.length).toBeGreaterThan(0);
    expect(view.matches.rows.length).toBeLessThanOrEqual(6);
  });

  it("starts a new rule empty and not savable", () => {
    const view = editor({});
    expect(view).toMatchObject({ title: "New rule", valid: false, previous: null });
    expect(view.issues.merchant).toBe("Add a condition");
    expect(view.matches).toMatchObject({ count: "0 transactions", rows: [], more: null });
  });

  it("reads a draft and names what an added line still needs", () => {
    const draft = { ...emptyDraft(), merchant: "ramen", merchantOp: "contains" };
    const view = editor({ draft, shown: ["rename"] });
    expect(view.issues.rename).toBe("Enter a name");
    expect(view.matches.count).not.toBe("0 transactions");
  });

  it("refuses a payback with a condition on money out", () => {
    const draft = {
      ...emptyDraft(),
      merchant: "Sam Rivera",
      amountOp: "gt",
      from: "10",
      paybackCategoryId: "restaurants",
    };
    const view = editor({ draft });
    expect(view.issues.payback).toBe("Needs money in, Amount is money out");
    expect(view.valid).toBe(false);
  });

  it("says a missing rule is gone", () => {
    expect(editor({ id: "gone" }).missing).toBe("Rule not found");
  });
});
