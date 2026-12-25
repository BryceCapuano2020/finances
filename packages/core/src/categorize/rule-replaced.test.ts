import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import type { Rule, Snapshot, Transaction } from "../domain.ts";
import { listedRows } from "../flows/listed.ts";
import { holds } from "../testkit/snapshot.ts";
import { ruleStats } from "./analyze.ts";
import { matchesRule } from "./match.ts";
import { ruleActivity } from "./rule-activity.ts";

const base = demoSnapshot();
const TODAY = "2031-03-20";
const template = base.transactions[0] as Transaction;
const rules: Rule[] = ["Sample Stall", "Sample Kiosk"].map((value, i) => ({
  id: `r${i + 1}`,
  criteria: { merchant: { op: "eq", value } },
  actions: { setCategoryId: "coffee" },
}));
const snapshot = (transactions: Transaction[]): Snapshot => ({ ...base, transactions, rules });
const tx = (id: string, date: string, over: Partial<Transaction> = {}): Transaction => ({
  ...template,
  id,
  date,
  merchant: "Sample Stall",
  categoryFromUser: false,
  pending: false,
  ...over,
});

const made = fc.array(
  fc.record({
    day: fc.integer({ min: 1, max: 6 }),
    pending: fc.boolean(),
    bank: fc.boolean(),
    merchant: fc.constantFrom("Sample Stall", "Sample Kiosk"),
    amountCents: fc.constantFrom(-500, -900),
    categoryFromUser: fc.boolean(),
    excluded: fc.boolean(),
  }),
  { maxLength: 14 },
);
const household = made.map((rows) =>
  snapshot(
    rows.map(({ day, bank, excluded, ...row }, i) =>
      tx(`${bank ? "bank" : "monarch"}:${i}`, `2031-03-0${day}`, {
        ...row,
        ...(excluded ? { countAsSpending: false } : {}),
      }),
    ),
  ),
);

describe("rule matches and replaced pending copies", () => {
  test("a pending copy and the posted row that replaced it are one match", () => {
    const s = snapshot([
      tx("monarch:a", "2031-03-02", { pending: true }),
      tx("bank:b", "2031-03-03"),
    ]);
    const activity = ruleActivity(s, "r1", TODAY);
    expect(activity.rows.map((t) => t.id)).toEqual(["bank:b"]);
    expect(activity.months.at(-1)?.count).toBe(1);
    expect(ruleStats(s)[0]?.matchIds).toEqual(["bank:b"]);
  });

  test("a rule that matched only the replaced copy stays used and blocked", () => {
    const pair = [
      tx("monarch:a", "2031-03-02", { pending: true, rawDescription: "PENDING AUTH" }),
      tx("bank:b", "2031-03-03", { rawDescription: "STALL" }),
    ];
    const auth: Rule = {
      id: "auth",
      criteria: { statementContains: "PENDING AUTH" },
      actions: { setCategoryId: "dining" },
    };
    const s = { ...snapshot(pair), rules: [auth] };
    expect(ruleStats(s)).toMatchObject([{ matchIds: [], unused: false }]);
    expect(ruleStats(s, [rules[0] as Rule, auth])[1]).toMatchObject({
      unused: false,
      blockedBy: "r1",
    });
  });

  test("a rule matches the rows the Transactions list shows for it", () => {
    holds(household, (s) => {
      for (const rule of s.rules) {
        const shown = listedRows(s).filter((t) => !t.categoryFromUser && matchesRule(rule, t));
        const ids = shown.map((t) => t.id).sort();
        const activity = ruleActivity(s, rule.id, TODAY);
        expect(activity.rows.map((t) => t.id).sort()).toEqual(ids);
        expect(activity.months.at(-1)?.count).toBe(ids.length);
        expect(
          ruleStats(s)
            .find((r) => r.id === rule.id)
            ?.matchIds.toSorted(),
        ).toEqual(ids);
      }
    });
  });
});
