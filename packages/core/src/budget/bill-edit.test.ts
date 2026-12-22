import { describe, expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { entry } from "../testkit/schedule.ts";
import { billAmountEdit } from "./bill-edit.ts";

const bill = entry({ amountCents: -5_317, anchor: "2041-03-10", amountFrom: "2041-01-01" });
const snapshot: Snapshot = {
  asOf: "2041-03-20",
  accounts: [],
  categories: [],
  transactions: [],
  budget: [],
  recurring: [],
  schedule: [bill],
  rules: [],
  holdings: [],
};
const edited = (cents: number) =>
  billAmountEdit(snapshot, bill.id, cents, "2041-03", "2041-03-20")?.entry;

describe("billAmountEdit", () => {
  it("dates a new amount from today, as saving does", () => {
    expect(edited(6_473)).toMatchObject({ amountCents: -6_473, amountFrom: "2041-03-20" });
    expect(edited(5_317)?.amountFrom).toBe("2041-01-01");
  });
});
