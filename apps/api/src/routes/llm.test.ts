import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Spend } from "../db/spend.ts";
import { llmRoutes } from "./llm.ts";

it("reports the month's budget", async () => {
  const spend = d1Spend(testD1());
  await spend.record({
    at: "2030-02-02T00:00:00Z",
    feature: "baseline",
    model: "m",
    costCents: 600,
  });
  const app = llmRoutes(
    () => spend,
    () => new Date("2030-02-15T00:00:00Z"),
  );
  const res = await app.request("/budget");
  expect(await res.json()).toEqual({
    month: "2030-02",
    capCents: 2500,
    spentCents: 600,
    remainingCents: 1900,
  });
});
