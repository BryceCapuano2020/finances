import { describe, expect, it } from "vitest";
import { addDays, monthLength } from "../dates.ts";
import { suggest } from "./suggest.ts";
import { row } from "./testkit.ts";

const months = Array.from({ length: 12 }, (_, i) => {
  const year = i < 6 ? 2029 : 2030;
  return { year, month: ((i + 6) % 12) + 1 };
});

const paidOn = (day: number, drift: number[]) =>
  months.map(({ year, month }, i) => {
    const on = `${year}-${String(month).padStart(2, "0")}`;
    const at = Math.min(day, monthLength(year, month));
    return addDays(`${on}-${String(at).padStart(2, "0")}`, drift[i % drift.length] as number);
  });

const patterns = [
  [0, 1, -1],
  [1, -1, 0],
  [-1, 0, 1],
  [1, -1],
  [-1, 1],
];

describe("a steady monthly charge near month end", () => {
  it.each(Array.from({ length: 31 }, (_, i) => i + 1))("is found on day %i", (day) => {
    const missed = patterns.filter((drift) => {
      const dates = paidOn(day, drift);
      const t = dates.map((date) => row(date, -1200, "Cloudkeep"));
      const today = addDays(dates.at(-1) as string, 3);
      return suggest(t, [], today)[0]?.strength !== "strong";
    });
    expect(missed).toEqual([]);
  });
});
