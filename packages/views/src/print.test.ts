import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { prepare, type View } from "./context.ts";
import { printView } from "./print.ts";

const views: Record<string, View> = {
  echo: ({ snapshot, today }, params) => ({
    today,
    rows: snapshot.transactions.length,
    params,
  }),
};
const file = () => JSON.stringify(demoSnapshot());

describe("printView", () => {
  it("prints a view of the household file", () => {
    const out = printView(views, ["house.json", DEMO_TODAY, "echo", '{"p":"2026-01"}'], file);
    expect(JSON.parse(out)).toEqual({
      today: DEMO_TODAY,
      rows: demoSnapshot().transactions.length,
      params: { p: "2026-01" },
    });
  });

  it("names the views when asked for one it lacks", () => {
    for (const args of [
      ["house.json", DEMO_TODAY, "constructor"],
      ["house.json", "today", "echo"],
      [],
    ])
      expect(() => printView(views, args, file)).toThrow("<echo>");
  });
});

describe("prepare", () => {
  it("shows cents only when the household asks for them", () => {
    const snapshot = demoSnapshot();
    const shown = { ...snapshot, preferences: { showCents: true } as never };
    expect(prepare({ snapshot, today: DEMO_TODAY }).money.formatCents(150)).toBe("$2");
    expect(prepare({ snapshot: shown, today: DEMO_TODAY }).money.formatCents(150)).toBe("$1.50");
  });

  it("drops hidden accounts and takes a history start", () => {
    const snapshot = demoSnapshot();
    const accounts = snapshot.accounts.map((a, i) => ({ ...a, hidden: i === 0 }));
    const context = { snapshot: { ...snapshot, accounts }, today: DEMO_TODAY };
    expect(prepare(context).snapshot.accounts).toHaveLength(accounts.length - 1);
    expect(prepare(context, { historyFrom: "2026-02-01" }).historyFrom).toBe("2026-02-01");
  });
});
