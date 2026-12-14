import { expect, test } from "vitest";
import { addDays, monthEnd } from "../dates.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { changeTone, historyStart, usualByCategory } from "./usual.ts";

const from = "2030-12-01";
const to = monthEnd("2030-12");

test("matches the usual and spent figures on the cash flow categories", () => {
  const snapshot = demoSnapshot();
  const rows = new Map(
    usualByCategory(snapshot, from, to, DEMO_TODAY).map((r) => [r.categoryId, r]),
  );
  const nodes = cashFlow(snapshot, from, to, { today: DEMO_TODAY }).nodes.filter(
    (n) => n.kind === "category" && n.categoryId,
  );
  expect(nodes.length).toBeGreaterThan(5);
  for (const n of nodes) {
    const row = rows.get(n.categoryId ?? "");
    expect(row?.spentCents).toBe(n.valueCents);
    expect(row?.usualCents ?? null).toBe(n.usualCents);
  }
});

test("reports drift as spent minus usual", () => {
  const rows = usualByCategory(demoSnapshot(), from, to, DEMO_TODAY);
  for (const r of rows)
    expect(r.driftCents).toBe(r.usualCents === null ? null : r.spentCents - r.usualCents);
});

test("calls a gap over or under only when it is meaningful", () => {
  expect(changeTone(50_000, 20_000)).toBe("over");
  expect(changeTone(5_000, 20_000)).toBe("under");
  expect(changeTone(20_500, 20_000)).toBeNull();
  expect(changeTone(5_000, null)).toBeNull();
});

test("starts history on the first of the month a year back", () => {
  expect(historyStart("2030-12-10")).toBe("2029-12-01");
  expect(addDays(historyStart(DEMO_TODAY), 0)).toBe("2029-12-01");
});
