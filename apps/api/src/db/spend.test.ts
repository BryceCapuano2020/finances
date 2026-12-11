import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Spend } from "./spend.ts";

it("totals spend within a calendar month", async () => {
  const spend = d1Spend(testD1());
  await spend.record({
    at: "2030-01-31T23:00:00Z",
    feature: "baseline",
    model: "m",
    costCents: 40,
  });
  await spend.record({
    at: "2030-02-01T00:00:00Z",
    feature: "baseline",
    model: "m",
    costCents: 35,
  });
  await spend.record({ at: "2030-02-20T00:00:00Z", feature: "baseline", model: "m", costCents: 5 });
  expect(await spend.monthTotal("2030-02")).toBe(40);
  expect(await spend.monthTotal("2030-03")).toBe(0);
});
