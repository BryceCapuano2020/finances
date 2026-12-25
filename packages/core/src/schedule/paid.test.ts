import { describe, expect, it } from "vitest";
import { proposeEdits } from "./edits.ts";
import { entryStatuses } from "./overview.ts";
import { settle } from "./settle.ts";
import { entry, monthly, rows } from "./testkit.ts";

const netco = entry({
  name: "Netco",
  amountCents: -1_500,
  anchor: "2030-01-05",
  cadence: monthly(5),
});

describe("dates already dealt with", () => {
  it("leaves the old months paid after a price rise is accepted", () => {
    const paid = [
      ...rows(["2029-12-05", "2030-01-05"], -1_000, "Netco"),
      ...rows(["2030-02-05"], -1_500, "Netco"),
    ];
    const raised = { ...netco, amountFrom: "2030-02-05" };
    const [january] = settle([raised], paid, "2030-01-01", "2030-01-31", "2030-02-20");
    expect(january).toMatchObject({ status: "paid", expectedCents: 1_000 });
  });

  it("still shows one short month as part paid", () => {
    const paid = [...rows(["2030-01-05"], -700, "Netco"), ...rows(["2030-02-05"], -1_500, "Netco")];
    const [january] = settle([netco], paid, "2030-01-01", "2030-01-31", "2030-02-20");
    expect(january?.status).toBe("part-paid");
  });

  it("never names a cleared miss as next due", () => {
    const paid = rows(["2030-01-05", "2030-03-05"], -1_500, "Netco");
    const range = { from: "2030-02-01", to: "2030-02-28" };
    const status = entryStatuses([netco], paid, "2030-03-20", range).get("Netco");
    expect(status).toEqual({ nextDue: null, status: "unpaid" });
  });
});

describe("a raise", () => {
  const pay = entry({ amountCents: 200_000, anchor: "2030-01-05", cadence: monthly(5) });
  const history = [
    ...rows(["2030-01-05", "2030-02-05"], 200_000, "Northwind"),
    ...rows(["2030-03-05"], 280_000, "Northwind"),
  ];

  it("settles the paycheck it arrives as", () => {
    const [march] = settle([pay], history, "2030-03-01", "2030-03-31", "2030-03-20");
    expect(march).toMatchObject({ status: "paid", paidCents: 280_000 });
  });

  it("is offered as the new amount", () => {
    expect(proposeEdits([pay], history, "2030-03-20")).toEqual([
      { entryId: "e1", reason: "amount", amountCents: 280_000, since: "2030-03-05" },
    ]);
  });
});
