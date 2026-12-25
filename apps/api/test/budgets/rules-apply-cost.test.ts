import { beforeAll, describe, expect, it } from "vitest";
import { type Measured, measureApp } from "./measure.ts";
import { SEED_LAST_DAY } from "./seed-ledger.ts";

const apply = {
  route: "POST /api/rules/apply",
  method: "POST",
  url: "/api/rules/apply",
  body: { today: SEED_LAST_DAY },
} as const;

const measurements: Measured[] = [];

beforeAll(async () => {
  const run = await measureApp();
  measurements.push(await run(apply), await run(apply));
}, 60_000);

describe("rules apply cost", () => {
  it("reads only what the rules need and writes only changed rows", () => {
    const [first] = measurements as [Measured, Measured];
    expect(first.status).toBe(200);
    expect(first.queries).toBeLessThanOrEqual(15);
    expect(first.rowsRead).toBeLessThanOrEqual(4_000);
    expect(first.rowsWritten).toBeLessThanOrEqual(440);
  });

  it("a second apply changes nothing and writes only its running mark", () => {
    const [, second] = measurements as [Measured, Measured];
    expect(second.rowsWritten).toBe(2);
    expect(second.rowsRead).toBeLessThanOrEqual(3_600);
  });
});
