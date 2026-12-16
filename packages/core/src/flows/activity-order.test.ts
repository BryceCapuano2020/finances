import { describe, expect, it } from "vitest";
import { activityOrder } from "./activity-order.ts";

const rows = [
  { id: "a", date: "2030-12-02", amountCents: -500 },
  { id: "b", date: "2030-12-09", amountCents: 9000 },
  { id: "c", date: "2030-12-05", amountCents: -2000 },
  { id: "d", date: "2030-12-07", amountCents: 2000 },
];
const ids = (sort: Parameters<typeof activityOrder>[1]) =>
  activityOrder(rows, sort).map((r) => r.id);

describe("activityOrder", () => {
  it.each([
    ["newest", ["b", "d", "c", "a"]],
    ["oldest", ["a", "c", "d", "b"]],
    ["biggest", ["b", "d", "c", "a"]],
    ["smallest", ["a", "d", "c", "b"]],
  ] as const)("sorts %s", (sort, order) => {
    expect(ids(sort)).toEqual(order);
  });

  it("breaks a tie in size by the newest date, money in or out", () => {
    const tied = activityOrder(
      [
        { id: "out", date: "2030-12-01", amountCents: -1500 },
        { id: "in", date: "2030-12-03", amountCents: 1500 },
      ],
      "smallest",
    );
    expect(tied.map((r) => r.id)).toEqual(["in", "out"]);
  });

  it("leaves the rows it was given in their order", () => {
    activityOrder(rows, "biggest");
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  });
});
