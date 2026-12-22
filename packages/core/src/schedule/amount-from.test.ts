import { describe, expect, it } from "vitest";
import { proposeEdits } from "./edits.ts";
import { settle } from "./settle.ts";
import { entry, monthly, rows } from "./testkit.ts";

const gym = entry({
  name: "Gym",
  amountCents: -5000,
  anchor: "2030-01-05",
  cadence: monthly(5),
  amountFrom: "2030-03-20",
});
const netco = entry({
  name: "Netco",
  amountCents: -1900,
  anchor: "2030-01-05",
  cadence: monthly(5),
  amountFrom: "2030-04-05",
});
const netcoRows = [
  ...rows(["2030-01-05", "2030-02-05"], -1000, "Netco"),
  ...rows(["2030-03-05"], -1400, "Netco"),
  ...rows(["2030-04-05"], -1900, "Netco"),
];
const gymRows = rows(["2030-01-05", "2030-02-05", "2030-03-05"], -3000, "Gym");
const statuses = (dues: { status: string }[]) => dues.map((d) => d.status);

describe("an amount applies from a date", () => {
  it("leaves paid months paid when an amount is raised early", () => {
    const dues = settle([gym], gymRows, "2030-01-01", "2030-03-31", "2030-03-20");
    expect(statuses(dues)).toEqual(["paid", "paid", "paid"]);
    expect(dues.map((d) => d.expectedCents)).toEqual([3000, 3000, 3000]);
    expect(proposeEdits([gym], gymRows, "2030-03-20")).toEqual([]);
  });

  it("leaves every earlier month paid after two price rises", () => {
    const dues = settle([netco], netcoRows, "2030-01-01", "2030-04-30", "2030-04-10");
    expect(statuses(dues)).toEqual(["paid", "paid", "paid", "paid"]);
  });

  it("holds dates from then on to the new amount", () => {
    const t = [...gymRows, ...rows(["2030-04-05"], -3000, "Gym")];
    const april = settle([gym], t, "2030-04-01", "2030-04-30", "2030-04-10");
    expect(statuses(april)).toEqual(["part-paid"]);
  });

  it("applies always when no date is stored", () => {
    const dues = settle(
      [{ ...gym, amountFrom: null }],
      gymRows,
      "2030-03-01",
      "2030-03-31",
      "2030-03-20",
    );
    expect(statuses(dues)).toEqual(["part-paid"]);
  });
});
