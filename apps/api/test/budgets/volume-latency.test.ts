import { beforeAll, describe, expect, it } from "vitest";
import { type Timing, VOLUME_ROUTES, VOLUME_TOOLS, volumeTimings } from "./volume-latency.ts";

const RUNS = Number(process.env.VOLUME_RUNS ?? 5);
const LIMIT_MS = 150;
const TOLERANCE = 1.5;

const timings = new Map<string, Timing>();

// Wall-clock timing depends on how busy the machine is, so `npm test` skips it.
// Run by hand: VOLUME_TIMING=1 npx vitest run test/budgets/volume-latency.test.ts
// The deterministic gate is volume-rows.test.ts.
const enabled = Boolean(process.env.VOLUME_TIMING);

beforeAll(async () => {
  if (!enabled) return;
  for (const t of await volumeTimings(RUNS)) timings.set(t.name, t);
  console.log(
    [...timings.values()]
      .map((t) => `VOLUME ${t.name}: ${t.ms.toFixed(1)} ms, ${t.bytes} bytes`)
      .join("\n"),
  );
}, 180_000);

const names = [...Object.keys(VOLUME_ROUTES), ...Object.keys(VOLUME_TOOLS).map((n) => `mcp ${n}`)];

describe.skipIf(!enabled)("API latency at volume", () => {
  it.each(names)("%s answers within the budget", (name) => {
    const timing = timings.get(name);
    expect(timing, `no timing for ${name}`).toBeDefined();
    expect(timing?.ms).toBeLessThanOrEqual(LIMIT_MS * TOLERANCE);
  });
});
