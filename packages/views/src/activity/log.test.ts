import type { ChangeBatch } from "@finances/core";
import { describe, expect, test } from "vitest";
import { moneyFormat } from "../format.ts";
import { batchMoney } from "./log.ts";

const inflow = (amountCents: number): ChangeBatch => ({
  id: "b1",
  at: "2030-01-02T00:00:00Z",
  actor: { kind: "user" },
  rows: [
    {
      entity: "transaction",
      entityId: "t1",
      field: "category_id",
      before: null,
      after: "groceries",
      amountCents,
    },
  ],
});

describe("the activity amount", () => {
  test("has no plus sign when the shown value is zero", () => {
    expect(batchMoney(inflow(20), moneyFormat(false))?.text).toBe("$0");
    expect(batchMoney(inflow(20), moneyFormat(true))?.text).toBe("+$0.20");
    expect(batchMoney(inflow(50), moneyFormat(false))?.text).toBe("+$1");
  });
});
