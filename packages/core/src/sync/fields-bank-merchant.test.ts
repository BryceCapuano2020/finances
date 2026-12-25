import { describe, expect, it } from "vitest";
import { insertValues, postedValues } from "./fields.ts";
import type { BankRow } from "./types.ts";

const row = { merchant: "Sample Diner", pending: false } as BankRow;
const renamed = { merchant: "Diner Co", bank_merchant: "Sample Diner 1", reviewed: 0 };

describe("the bank's name on a row that carries over", () => {
  it("goes where the carried name goes", () => {
    expect(insertValues(row, renamed)).toMatchObject(renamed);
    expect(postedValues(row, { ...renamed, reviewed: 1 }, null)).toMatchObject({
      bank_merchant: "Sample Diner 1",
    });
  });

  it("is dropped when the posted row takes the bank's name", () => {
    expect(postedValues(row, renamed, null)).toMatchObject({
      merchant: "Sample Diner",
      bank_merchant: null,
    });
    expect(insertValues(row)).toMatchObject({ bank_merchant: null });
  });
});
