import { demoSnapshot, listedRows, type Snapshot, type Transaction } from "@finances/core";
import { expect, test } from "vitest";
import { applyStates, ruleChanges } from "./states.ts";

const base = demoSnapshot();
const template = base.transactions[0] as Transaction;
const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  ...template,
  id,
  accountId: "a1",
  amountCents: -2400,
  date: "2031-03-02",
  merchant: "Sample Diner",
  categoryFromUser: false,
  pending: false,
  ...over,
});
const rule = {
  id: "r1",
  criteria: { statementContains: "AUTH" },
  actions: { setMerchant: "Diner Co" },
};
const snapshot: Snapshot = {
  ...base,
  rules: [rule],
  transactions: [
    tx("monarch:p", { pending: true, rawDescription: "AUTH SAMPLE" }),
    tx("monarch:q", { rawDescription: "DONE SAMPLE" }),
  ],
};
const listed = (s: Snapshot) => listedRows(s).map((t) => t.id);

test("a rule applied on the screen keeps the pending charge and its posted row one", () => {
  const { before, after } = ruleChanges(snapshot, snapshot.rules, rule);
  const applied = applyStates(snapshot, after);
  expect(listed(applied)).toEqual(["monarch:q"]);
  expect(applyStates(applied, before).transactions).toEqual(snapshot.transactions);
});
