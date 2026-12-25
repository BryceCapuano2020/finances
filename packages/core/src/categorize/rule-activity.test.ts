import { describe, expect, test } from "vitest";
import { windowed } from "../budget/older.ts";
import { demoSnapshot } from "../demo/index.ts";
import type { Rule, Snapshot, Transaction } from "../domain.ts";
import { analyzeRules } from "./analyze.ts";
import { ruleActivity } from "./rule-activity.ts";

const base = demoSnapshot();
const TODAY = "2026-12-11";
const template = base.transactions[0] as Transaction;
const tx = (id: string, date: string, over: Partial<Transaction> = {}): Transaction => ({
  ...template,
  id,
  date,
  merchant: "Sample Stall",
  categoryFromUser: false,
  pending: false,
  ...over,
});
const rule = (id: string): Rule => ({
  id,
  criteria: { merchant: { op: "eq", value: "Sample Stall" } },
  actions: { setCategoryId: "coffee" },
});
const snapshot = (transactions: Transaction[]): Snapshot => ({
  ...base,
  transactions,
  rules: [rule("r1"), rule("r2")],
});

const rows = [
  tx("a", "2026-10-02"),
  tx("b", "2026-10-02"),
  tx("c", "2026-12-01"),
  tx("hand", "2026-12-02", { categoryFromUser: true }),
  tx("other", "2026-12-03", { merchant: "Elsewhere" }),
  tx("old", "2025-12-31"),
];

describe("ruleActivity", () => {
  test("the rows the Rules list counts, newest first", () => {
    const s = snapshot(rows);
    const listed = analyzeRules(s.rules, s.transactions)[0]?.matchIds;
    const activity = ruleActivity(s, "r1", TODAY);
    expect(activity.rows.map((t) => t.id)).toEqual(["c", "b", "a", "old"]);
    expect(activity.rows).toHaveLength(listed?.length ?? -1);
  });

  test("counts 12 months and averages the complete ones since the first match", () => {
    const activity = ruleActivity(snapshot(rows.filter((t) => t.id !== "old")), "r1", TODAY);
    expect(activity.months).toHaveLength(12);
    expect(activity.months.at(-3)).toEqual({ month: "2026-10", count: 2 });
    expect(activity.months.at(-1)).toEqual({ month: "2026-12", count: 1 });
    expect(activity.average).toBe(1);
  });

  test("has no average before a month is complete", () => {
    expect(ruleActivity(snapshot([tx("a", "2026-12-01")]), "r1", TODAY).average).toBeNull();
  });

  test("a match before the 12 months averages over all of them", () => {
    expect(ruleActivity(snapshot(rows), "r1", TODAY).average).toBe(0);
  });

  test("counts since the first loaded day, whatever the rule matched", () => {
    const full = snapshot([...rows, tx("start", "2025-03-09", { merchant: "Elsewhere" })]);
    expect(ruleActivity(full, "r1", TODAY).since).toBe("2025-03");
    expect(ruleActivity(windowed(full, "2025-12-01"), "r1", TODAY).since).toBe("2025-12");
    expect(ruleActivity(snapshot([]), "r1", TODAY).since).toBeNull();
  });

  test("a rule that wins nothing, and a rule that is gone", () => {
    for (const id of ["r2", "missing"])
      expect(ruleActivity(snapshot(rows), id, TODAY)).toMatchObject({ rows: [], average: null });
  });
});
