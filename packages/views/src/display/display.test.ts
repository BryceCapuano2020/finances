import { DEMO_TODAY, demoSnapshot, PREFERENCES } from "@finances/core";
import { describe, expect, it } from "vitest";
import { displayViews } from "./index.ts";

const shown = (preferences: object = {}, snapshot: object = {}) =>
  displayViews.display?.({
    snapshot: { ...demoSnapshot(), ...snapshot, preferences },
    today: DEMO_TODAY,
  } as never) as Record<string, any>;

const rows = (view: Record<string, any>) => view.sections.flatMap((s: any) => s.rows);
const accentOf = (view: Record<string, any>) => view.sections.find((s: any) => s.accent).accent;
const row = (view: Record<string, any>, key: string) => rows(view).find((r: any) => r.key === key);

describe("display", () => {
  it("lists every Display page preference under its room, as web does", () => {
    const view = shown();
    expect(view.sections.map((s: any) => [s.title, s.rows.map((r: any) => r.key)])).toEqual([
      ["Spending", ["gapShading", "compareTo", "merchantSpark"]],
      ["Transactions", ["categoryIcons"]],
      ["Color", []],
      ["Money", ["showCents"]],
    ]);
    const onPage = Object.entries(PREFERENCES)
      .filter(([, spec]) => "onDisplayPage" in spec)
      .map(([key]) => key)
      .sort();
    expect([...rows(view).map((r: any) => r.key), accentOf(view).key].sort()).toEqual(onPage);
  });

  it("shows the stored choices", () => {
    const view = shown({ showCents: true, compareTo: "lastYear", accent: "slate" });
    expect(row(view, "showCents").on).toBe(true);
    expect(row(view, "compareTo")).toMatchObject({ label: "Compare with last year", on: true });
    expect(row(view, "gapShading").on).toBe(false);
    expect(
      accentOf(view)
        .options.filter((o: any) => o.selected)
        .map((o: any) => o.label),
    ).toEqual(["Slate"]);
  });

  it("says last year is not available without it, and can still turn it off", () => {
    const short = { transactions: [] };
    expect(row(shown({}, short), "compareTo")).toMatchObject({
      enabled: false,
      note: "Not available",
    });
    expect(row(shown({ compareTo: "lastYear" }, short), "compareTo").enabled).toBe(true);
  });
});
