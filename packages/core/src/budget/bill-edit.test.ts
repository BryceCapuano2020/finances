import { describe, expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { entry } from "../testkit/schedule.ts";
import { billAmountEdit } from "./bill-edit.ts";

const bill = entry({ amountCents: -5_000, anchor: "2030-03-10", amountFrom: "2030-01-01" });
const snapshot: Snapshot = {
  asOf: "2030-03-20",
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
  billAmountEdit(snapshot, bill.id, cents, "2030-03", "2030-03-20")?.entry;

describe("billAmountEdit", () => {
  it("dates a new amount from today, as saving does", () => {
    expect(edited(6_000)).toMatchObject({ amountCents: -6_000, amountFrom: "2030-03-20" });
    expect(edited(5_000)?.amountFrom).toBe("2030-01-01");
  });
});
