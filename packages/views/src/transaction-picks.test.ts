import { DEMO_TODAY, demoSnapshot, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { views } from "./index.ts";

const demo = demoSnapshot();
const [first, second] = demo.categories.filter((c) => c.kind === "expense");
if (!first || !second) throw new Error("the demo has too few categories");

const snapshot: Snapshot = {
  ...demo,
  transactions: demo.transactions.map((t, i) => {
    if (i % 3 || t.amountCents > -200) return t;
    const parts = [first.id, i % 2 ? second.id : null].map((categoryId, n) => ({
      id: `${t.id}-${n}`,
      categoryId,
      amountCents: n ? t.amountCents + 100 : -100,
    }));
    return { ...t, categoryId: first.id, splits: parts };
  }),
};

type Drawn = { groups: { key: string; rows: { id: string }[] }[]; ids: string[]; all: boolean };

const ask = (name: string, params: object) =>
  views[name]?.({ snapshot, today: DEMO_TODAY }, params as Record<string, unknown>) as Drawn;

const queries = {
  "no filter": {},
  "a search": { text: "a" },
  "one category": { categoryIds: [first.id] },
  "two categories": { categoryIds: [first.id, second.id] },
  "no category": { categoryIds: [""] },
  "all but one category": { exceptCategoryIds: [first.id] },
  "one category but not another": {
    categoryIds: [first.id, second.id],
    exceptCategoryIds: [second.id],
  },
};

describe("picked rows", () => {
  it.each(Object.entries(queries))("are the rows on screen with %s", (_, query) => {
    for (const group of ["day", "category"]) {
      const { groups } = ask("transactions", { query, group });
      expect(groups.length).toBeGreaterThan(0);
      const closings = group === "day" ? [[]] : [[], groups.map((g) => g.key)];
      if (group === "category") closings.push(...groups.map((g) => [g.key]));
      for (const collapsed of closings) {
        const open = groups.filter((g) => !collapsed.includes(g.key));
        const drawn = new Set(open.flatMap((g) => g.rows.map((r) => r.id)));
        const picks = ask("transactionPicks", { query, group, collapsed });
        expect(picks.ids).toEqual([...drawn]);
        if (!drawn.size) expect(picks.all).toBe(false);
      }
    }
  });
});
