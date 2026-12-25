import { describe, expect, it } from "vitest";
import { addTransaction } from "./add-transaction.ts";
import { updateTransaction } from "./update-transaction.ts";

const NOW = "2030-03-01T00:00:00Z";
const TOO_EARLY = { ok: false, message: "date cannot be before 2000" };

describe("a day typed wrong on a row made by hand", () => {
  it("is refused when the row is added", () => {
    const input = {
      id: "hand:r",
      account_id: "hand:a",
      date: "0206-03-01",
      amount_cents: -450,
      merchant: "Stall",
      today: "2030-03-01",
    };
    const rows = [{ id: "hand:a", opened_on: "2030-01-01" }, null];
    expect(addTransaction.plan(rows, input, NOW)).toMatchObject(TOO_EARLY);
  });

  it("is refused when the row is moved", () => {
    const rows = [{ id: "hand:r", date: "2030-02-01", amount_cents: -450 }, null];
    const edit = { id: "hand:r", set: { date: "1999-12-31" } };
    expect(updateTransaction.plan(rows, edit, NOW)).toMatchObject(TOO_EARLY);
  });
});
