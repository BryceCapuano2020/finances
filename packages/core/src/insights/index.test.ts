import { describe, expect, it } from "vitest";
import type { Insight, Snapshot } from "../domain.ts";
import { runDetectors } from "./index.ts";
import { account, category, emptySnapshot, goal, line, rule, stream, tx } from "./testkit.ts";

const BANNED = [
  "quietly",
  "leverage",
  "robust",
  "seamless",
  "comprehensive",
  "crucial",
  "pivotal",
  "delve",
  "harness",
  "showcase",
  "streamline",
  "empower",
  "elevate",
  "foster",
  "ensure",
  "unlock",
  "navigate",
  "landscape",
  "journey",
  "notably",
  "furthermore",
  "moreover",
  "additionally",
  "genuinely",
  "truly",
];

const richSnapshot = (): Snapshot => {
  const months = ["2026-09", "2026-10", "2026-11"];
  const paydays = ["2026-11-03", "2026-11-17", "2026-12-01", "2026-12-15"];
  return {
    ...emptySnapshot(),
    bufferTargetCents: 500000,
    accounts: [
      account({ id: "chk", balanceCents: 4000000 }),
      account({ id: "card", type: "credit", institution: "Chase", balanceCents: -50000 }),
    ],
    categories: [
      category({ id: "rent", name: "Rent", variability: "fixed" }),
      category({ id: "pay", name: "Paycheck", kind: "income" }),
      category({ id: "fees", name: "Bank Fees" }),
      category({ id: "dining", name: "Dining" }),
    ],
    transactions: [
      ...months.map((m, i) =>
        tx({
          id: `rent${i}`,
          date: `${m}-02`,
          amountCents: -180000,
          categoryId: "rent",
          merchant: "Landlord",
        }),
      ),
      ...paydays.map((d, i) =>
        tx({
          id: `pay${i}`,
          date: d,
          amountCents: 250000,
          categoryId: "pay",
          merchant: "Acme Payroll",
        }),
      ),
      tx({ id: "s1", merchant: "Subscription", date: "2026-12-02" }),
      tx({ id: "s2", merchant: "Subscription", date: "2026-12-03" }),
      tx({
        id: "m1",
        merchant: "Chase Card Payment",
        amountCents: -120000,
        categoryId: "fees",
        date: "2026-12-04",
      }),
      ...["2026-10-20", "2026-11-20", "2026-12-10"].map((d, i) =>
        tx({ id: `v${i}`, date: d, amountCents: -6000, merchant: "Vault Transfer" }),
      ),
    ],
    budget: [
      line({ month: "2026-12", categoryId: "rent", plannedCents: 150000 }),
      line({ month: "2026-10", categoryId: "dining", rolloverCents: -5000 }),
      line({ month: "2026-11", categoryId: "dining", rolloverCents: -9000 }),
      line({ month: "2026-12", categoryId: "dining", rolloverCents: -19000 }),
    ],
    recurring: [
      stream({ id: "gym", merchant: "Gym", lastDate: "2026-08-01", nextDate: "2027-01-01" }),
    ],
    goals: [goal({ id: "g1", name: "Trip", targetCents: 60000, monthlyPlannedCents: 10000 })],
    rules: [
      rule({
        id: "r1",
        criteria: { merchant: { op: "eq", value: "Vault" } },
        actions: { setCategoryId: "x" },
      }),
      rule({
        id: "r2",
        criteria: { merchant: { op: "eq", value: "vault" } },
        actions: { setCategoryId: "x" },
      }),
      rule({
        id: "r3",
        criteria: { merchant: { op: "contains", value: "vault" } },
        actions: { linkGoalId: "g1" },
      }),
    ],
  };
};

const text = (insights: Insight[]) => insights.flatMap((i) => [i.title, i.detail]);

describe("runDetectors", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(runDetectors(emptySnapshot())).toEqual([]);
  });

  it("produces insights of every kind from a rich snapshot", () => {
    const kinds = new Set(runDetectors(richSnapshot()).map((i) => i.kind));
    expect(kinds).toEqual(new Set(["budget_drift", "cash_savings", "data_hygiene"]));
  });

  it("sorts by severity then key", () => {
    const insights = runDetectors(richSnapshot());
    const rank = { act: 0, warn: 1, info: 2 };
    const sorted = [...insights].sort(
      (a, b) => rank[a.severity] - rank[b.severity] || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
    expect(insights).toEqual(sorted);
  });

  it("is deterministic and keeps keys unique", () => {
    const first = runDetectors(richSnapshot());
    expect(runDetectors(richSnapshot())).toEqual(first);
    expect(new Set(first.map((i) => i.key)).size).toBe(first.length);
  });

  it("keeps copy short and clean", () => {
    const insights = runDetectors(richSnapshot());
    for (const copy of text(insights)) {
      const lower = copy.toLowerCase();
      for (const word of BANNED) expect(lower).not.toContain(word);
      expect(copy).not.toMatch(/[—–·]/);
      expect(copy).not.toMatch(/\bnot\b.*\bbut\b/i);
    }
    for (const insight of insights) {
      expect(insight.title).not.toContain("\n");
      expect(insight.title).toMatch(/\d/);
      expect(insight.detail.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it("keeps chores out of the insights", () => {
    const keys = runDetectors(richSnapshot()).map((i) => i.key);
    expect(keys.some((k) => k.includes("generic_merchant") || k.includes("duplicate_rules"))).toBe(
      false,
    );
  });

  it("gives every insight a label and keeps one insight per label", () => {
    const insights = runDetectors(richSnapshot());
    const labels = insights.map((i) => i.label);
    expect(labels.every(Boolean)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("dedupes insights that share a label, keeping the most severe", () => {
    const snapshot = richSnapshot();
    snapshot.transactions.push(
      tx({
        id: "m2",
        merchant: "Chase Card Payment",
        amountCents: -90000,
        categoryId: "fees",
        date: "2026-12-05",
      }),
    );
    const matches = runDetectors(snapshot).filter((i) => i.label === "Chase Card Payment");
    expect(matches).toHaveLength(1);
  });
});
