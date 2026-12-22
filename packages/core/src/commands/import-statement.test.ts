import { describe, expect, it } from "vitest";
import { freshRows, importStatement } from "./import-statement.ts";

const line = (day: number, amount_cents = -5_000, description = "CORNER GROCER 0012") => ({
  date: `2030-11-${String(day).padStart(2, "0")}`,
  amount_cents,
  description,
});

const feed = (day: number, amount_cents = -5_000, description = "Corner Grocer") => ({
  id: `plaid:${day}:${amount_cents}`,
  ...line(day, amount_cents, description),
});

// The feed dates a charge by purchase, a statement by posting.
describe("statement lines the bank feed already brought", () => {
  it.each([0, 2, 4])("skips a line dated %i days after the feed's", (days) => {
    expect(freshRows([line(2 + days)], [feed(2)])).toEqual([]);
  });

  it("skips it whatever the two sources call it", () => {
    expect(freshRows([line(4, -5_000, "POS PURCHASE 4411")], [feed(2)])).toEqual([]);
  });

  it("adds a line further off or at another amount", () => {
    expect(freshRows([line(7)], [feed(2)])).toEqual([line(7)]);
    expect(freshRows([line(4, -5_001)], [feed(2)])).toEqual([line(4, -5_001)]);
  });

  it("pairs one to one", () => {
    expect(freshRows([line(3), line(4)], [feed(2)])).toHaveLength(1);
  });

  it("pairs as many as it can", () => {
    expect(freshRows([line(5), line(8)], [feed(3), feed(6)])).toEqual([]);
  });

  it("needs the same day for a line another statement added", () => {
    const earlier = { id: "import:1:0", ...line(2) };
    expect(freshRows([line(4)], [earlier])).toEqual([line(4)]);
    expect(freshRows([line(2)], [earlier])).toEqual([]);
  });
});

describe("statement lines a person removed", () => {
  it("skips one line for each removed row", () => {
    expect(freshRows([line(2), line(2)], [], [line(2)])).toEqual([line(2)]);
    expect(freshRows([line(2), line(2)], [], [line(2), line(2)])).toEqual([]);
  });

  it("needs the same day, amount and a similar description", () => {
    const others = [line(3), line(2, -5_001), line(2, -5_000, "Juniper Cafe")];
    expect(freshRows([line(2)], [], others)).toEqual([line(2)]);
  });

  it("lets an exact description claim its row before a looser one", () => {
    const kept = { id: "monarch:1", ...line(2, -5_000, "Juniper Cafe") };
    const gone = line(2, -5_000, "Juniper SQ 4417");
    expect(freshRows([gone, line(2, -5_000, "Cafe Ann")], [kept], [gone])).toEqual([]);
  });

  // The bank row is the removed row's other copy, so both answer for one charge.
  it("does not let a removed row and its bank copy hold two lines", () => {
    expect(freshRows([line(2), line(4)], [feed(2)], [line(2)])).toEqual([line(4)]);
  });
});

const statement = (patch: Record<string, unknown> = {}) => ({
  account: "a1",
  start: "2030-10-01",
  end: "2030-10-31",
  opening_cents: 500_000,
  closing_cents: 200_000,
  rows: [{ date: "2030-10-09", amount_cents: -300_000, description: "Rent" }],
  import_id: "import:1",
  existing: [],
  removed: [],
  newest_statement_end: null,
  typed_balance_date: null,
  ...patch,
});

const balanceSet = (patch: Record<string, unknown> = {}) => {
  const planned = importStatement.plan(
    [{ source: "manual" }, null],
    statement(patch),
    "2030-11-10T00:00:00Z",
  );
  if (!planned.ok) throw new Error(planned.message);
  const op = planned.plan.ops.find((o) => o.table === "accounts");
  return op && "values" in op ? op.values.balance_cents : null;
};

describe("the balance an imported statement sets", () => {
  it("sets it from the first statement", () => {
    expect(balanceSet()).toBe(200_000);
  });

  it.each([
    ["2030-09-30", 200_000],
    ["2030-10-31", null],
    ["2030-11-30", null],
  ])("after a statement ending %s it sets %s", (newest_statement_end, expected) => {
    expect(balanceSet({ newest_statement_end })).toBe(expected);
  });

  it("leaves a balance typed after the statement's end date", () => {
    expect(balanceSet({ typed_balance_date: "2030-11-01" })).toBeNull();
    expect(balanceSet({ typed_balance_date: "2030-10-31" })).toBe(200_000);
  });

  it("sets it when the ledger already holds every row", () => {
    const held = {
      id: "monarch:1",
      date: "2030-10-09",
      amount_cents: -300_000,
      description: "Rent",
    };
    expect(balanceSet({ existing: [held] })).toBe(200_000);
  });

  it("sets it from a statement with no rows", () => {
    expect(balanceSet({ opening_cents: 200_000, rows: [] })).toBe(200_000);
  });

  it("reads a card statement as money owed, and a card credit as money held", () => {
    const card = { owed: true, opening_cents: 0, rows: [] };
    expect(balanceSet({ ...card, closing_cents: 40_000, opening_cents: 40_000 })).toBe(-40_000);
    expect(balanceSet({ ...card, closing_cents: -2_500, opening_cents: -2_500 })).toBe(2_500);
  });

  // Whatever order statements arrive in, the balance ends at the latest one.
  it("ends at the latest statement whatever the import order", () => {
    const ends = ["2030-08-31", "2030-09-30", "2030-10-31"];
    const orders = ends.flatMap((a) =>
      ends.flatMap((b) => ends.flatMap((c) => (new Set([a, b, c]).size === 3 ? [[a, b, c]] : []))),
    );
    for (const order of orders) {
      let newest: string | null = null;
      let balance: unknown = null;
      for (const end of order) {
        const closing_cents = ends.indexOf(end) + 1;
        balance =
          balanceSet({
            start: "2030-08-01",
            end,
            opening_cents: closing_cents,
            closing_cents,
            rows: [],
            newest_statement_end: newest,
          }) ?? balance;
        if (!newest || end > newest) newest = end;
      }
      expect(balance).toBe(3);
    }
  });
});
