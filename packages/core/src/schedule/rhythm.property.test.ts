import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween } from "../dates.ts";
import { holds } from "../testkit/snapshot.ts";
import { dueDates } from "./cadence.ts";
import { suggest } from "./suggest.ts";
import { row } from "./testkit.ts";
import type { ScheduleEntry } from "./types.ts";

const STEPS = {
  weekly: (i: number) => addDays("2030-01-07", i * 7),
  fortnightly: (i: number) => addDays("2030-01-07", i * 14),
  monthly: (i: number) => `${addMonths("2030-01", i)}-12`,
  twiceMonthly: (i: number) => `${addMonths("2030-01", Math.floor(i / 2))}-${i % 2 ? "27" : "12"}`,
  quarterly: (i: number) => `${addMonths("2030-01", i * 3)}-12`,
};

const history = fc
  .record({
    step: fc.constantFrom(...Object.values(STEPS)),
    charges: fc.array(
      fc.record({
        drift: fc.integer({ min: -2, max: 2 }),
        missed: fc.boolean(),
        raised: fc.boolean(),
      }),
      { minLength: 3, maxLength: 14 },
    ),
  })
  .map(({ step, charges }) =>
    charges.flatMap(({ drift, missed, raised }, i) =>
      missed && i % 3 === 1
        ? []
        : [
            row(addDays(step(i), drift), raised ? -4_200 : -4_000, "Cloudkeep", {
              categoryId: "c",
            }),
          ],
    ),
  );

const categories = [
  { id: "c", name: "Utilities", group: "Bills", kind: "expense", variability: "fixed" },
] as Parameters<typeof suggest>[3];

const shape = (entries: ScheduleEntry[]) => entries.map((e) => [e.cadence, e.amountCents]);

describe("a suggestion with nothing new paid", { timeout: 60_000 }, () => {
  it("keeps its cadence and amount until the next expected date", () => {
    holds(
      fc.record({ t: history, after: fc.integer({ min: 0, max: 4 }), later: fc.nat() }),
      ({ t, after, later }) => {
        const last = t
          .map((r) => r.date)
          .sort()
          .at(-1) as string;
        const today = addDays(last, after);
        const first = suggest(t, [], today, categories);
        const [entry] = first;
        if (!entry) return;
        const [next] = dueDates(entry, addDays(today, 1), addDays(today, 800));
        if (!next) return;
        const before = addDays(next, -1);
        const span = Math.max(0, daysBetween(today, before));
        for (const day of [addDays(today, later % (span + 1)), before]) {
          if (day >= today) expect(shape(suggest(t, [], day, categories))).toEqual(shape(first));
        }
      },
      1000,
    );
  });
});
