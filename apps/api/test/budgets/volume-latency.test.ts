import { beforeAll, describe, expect, it } from "vitest";
import { type Timing, VOLUME_ROUTES, VOLUME_TOOLS, volumeTimings } from "./volume-latency.ts";

const RUNS = Number(process.env.VOLUME_RUNS ?? 5);
const LIMIT_MS = 150;
const TOLERANCE = 1.5;

const timings = new Map<string, Timing>();

beforeAll(async () => {
  for (const t of await volumeTimings(RUNS)) timings.set(t.name, t);
  console.log(
    [...timings.values()]
      .map((t) => `VOLUME ${t.name}: ${t.ms.toFixed(1)} ms, ${t.bytes} bytes`)
      .join("\n"),
  );
}, 180_000);

const names = [...Object.keys(VOLUME_ROUTES), ...Object.keys(VOLUME_TOOLS).map((n) => `mcp ${n}`)];

describe("API latency at volume", () => {
  it.each(names)("%s answers within the budget", (name) => {
    const timing = timings.get(name);
    expect(timing, `no timing for ${name}`).toBeDefined();
    expect(timing?.ms).toBeLessThanOrEqual(LIMIT_MS * TOLERANCE);
  });
});
