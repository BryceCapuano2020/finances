import { describe, expect, it } from "vitest";
import { scheduleView } from "./index.ts";
import { entry, monthly, row } from "./testkit.ts";

const timing = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
  ?.env.E2E_TIMING;

const BUDGET_MS = 100;

const day = (m: number, d: number) =>
  `${2028 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const payees = Array.from({ length: 40 }, (_, i) => i);

/** 40 entries over 4,000 transactions. A quiet household paid none of them in the last year. */
const household = (months: number) => ({
  entries: payees.map((i) =>
    entry({
      name: `Payee ${i}`,
      amountCents: -1000 - i * 100,
      anchor: "2029-01-05",
      cadence: monthly(1 + (i % 27)),
    }),
  ),
  rows: [
    ...Array.from({ length: 960 }, (_, i) =>
      row(day(i % months, 1 + ((i % 40) % 27)), -1000 - (i % 40) * 100, `Payee ${i % 40}`, {
        id: `b${i}`,
      }),
    ),
    ...Array.from({ length: 3040 }, (_, i) =>
      row(day(i % 24, 1 + (i % 27)), -500 - (i % 4000), `Shop ${i % 300}`, { id: `s${i}` }),
    ),
  ],
});

const fastest = (run: () => unknown) =>
  Math.min(
    ...[1, 2, 3, 4, 5].map(() => {
      const start = performance.now();
      run();
      return performance.now() - start;
    }),
  );

describe("reading the schedule", () => {
  it.runIf(timing === "1").each([24, 12])(
    "takes under 100 ms for bills paid over %i months @timing",
    (months) => {
      const { entries, rows } = household(months);
      const range = { from: "2029-12-01", to: "2029-12-31" };
      const took = fastest(() => scheduleView(entries, rows, range, "2029-12-28"));
      expect(took).toBeLessThan(BUDGET_MS);
    },
  );
});
