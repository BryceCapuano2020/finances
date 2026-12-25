import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { personPage } from "./person.ts";

const snapshot = demoSnapshot();
const context = { snapshot, today: snapshot.asOf };
const page = (params: object) =>
  personPage(context, params as Record<string, unknown>) as {
    missing: string | null;
    figure: { label: string; value: string; tone: string | null };
    totals: { label: string; value: string }[];
    direction: string;
    chart: { average: { value: string } | null; bars: { value: string }[] };
    visits: { opens: string }[];
  };

describe("person page", () => {
  test("money in one direction shows once, as the headline", () => {
    const view = page({ id: "Dana Brooks" });
    expect(view.figure).toMatchObject({ label: "In 12 months", value: "+$60", tone: "in" });
    expect(view.totals).toEqual([]);
    expect(view.chart.average).toBeNull();
    expect(view.chart.bars.at(-1)?.value).toBe("+$60");
    expect(view.visits.map((r) => r.opens)).toEqual(["t-dana", "t-dana-2"]);
  });

  test("money both ways shows net, in, out and an average", () => {
    const view = page({ id: "Morgan Reyes" });
    expect(view.figure.label).toBe("Net 12 months");
    expect(view.totals.map((t) => t.label)).toEqual(["In 12 months", "Out 12 months"]);
    expect(view.chart.average?.value).toMatch(/\$/);
  });

  test("a name with no rows", () => {
    expect(page({ id: "Nobody Here" })).toMatchObject({ missing: null, visits: [] });
  });
});

describe("person page rows and longer history", () => {
  const row = (id: string, date: string, extra: object = {}) => ({
    id,
    accountId: "checking",
    date,
    amountCents: 500,
    merchant: "Ada Sample",
    rawDescription: "VENMO PAYMENT ADA SAMPLE",
    providerCategory: null,
    categoryId: "transfer",
    notes: "",
    pending: false,
    reviewed: true,
    ...extra,
  });
  const made = (rows: object[], older?: object) => ({
    ...context,
    snapshot: {
      ...snapshot,
      transactions: rows,
      paybackLinks: [],
      transferPairs: [],
      older,
    } as typeof snapshot,
  });
  type Page = {
    missing: string | null;
    name: string;
    initials: string;
    empty: string | null;
    figure: unknown;
    chart: unknown;
    visits: { title: string; memo: string | null }[];
    more: boolean;
    loading: boolean;
    longer: { from: string } | null;
  };
  const run = (ctx: typeof context, params: object = {}) =>
    personPage(ctx, { id: "ada sample", ...params }) as Page;

  test("a row leads with its note, and repeats the name only to lead with its date", () => {
    const view = run(made([row("a", "2026-12-02", { notes: "Dinner" }), row("b", "2026-12-01")]));
    expect(view.visits.map((r) => [r.title, r.memo])).toEqual([
      ["Dinner", null],
      ["Ada Sample", null],
    ]);
    expect([view.name, view.initials]).toEqual(["Ada Sample", "AS"]);
  });

  test("shows ten rows until all are asked for", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(`r${i}`, `2026-12-${10 + i}`));
    expect(run(made(rows)).visits).toHaveLength(10);
    expect(run(made(rows)).more).toBe(true);
    expect(run(made(rows), { all: true })).toMatchObject({ more: false });
    expect(run(made(rows), { all: true }).visits).toHaveLength(12);
  });

  test("reads back when older rows may change what it shows", () => {
    const older = {
      before: "2025-12-01",
      firstDate: "2024-03-02",
      totals: [],
    };
    const ctx = made([row("a", "2026-12-02")], older);
    const waiting = run(ctx);
    expect(waiting).toMatchObject({ longer: { from: "2024-03-02" }, loading: true });
    const longer = made([row("a", "2026-12-02"), row("z", "2024-04-01")]).snapshot;
    const read = run(ctx, { longer });
    expect(read.loading).toBe(false);
    expect(read.visits).toHaveLength(2);
  });

  test("no rows says None, with no figure or chart", () => {
    expect(run(made([]))).toMatchObject({
      missing: null,
      empty: "None",
      figure: null,
      chart: null,
      visits: [],
    });
  });
});
