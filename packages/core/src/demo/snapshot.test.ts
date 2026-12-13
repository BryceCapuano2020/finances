import { expect, test } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../index.ts";

test("builds the same synthetic snapshot every time", () => {
  const snapshot = demoSnapshot();
  expect(snapshot.asOf).toBe(DEMO_TODAY);
  expect(snapshot.transactions.length).toBeGreaterThan(100);
  expect(demoSnapshot()).toEqual(snapshot);
});
