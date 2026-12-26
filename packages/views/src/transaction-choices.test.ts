import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { views } from "./index.ts";

const snapshot = demoSnapshot();
const ask = (name: string, params: object = {}) =>
  // biome-ignore lint/suspicious/noExplicitAny: views answer display objects
  views[name]?.({ snapshot, today: DEMO_TODAY }, params as Record<string, unknown>) as any;

describe("category choices", () => {
  it("lists every enabled category by group, then name, after Uncategorized", () => {
    const rows = ask("categoryChoices").rows;
    expect(rows[0]).toMatchObject({ id: null, name: "Uncategorized" });
    const keys = rows.slice(1).map((r: { group: string; name: string }) => `${r.group} ${r.name}`);
    expect(keys).toEqual([...keys].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
    expect(keys).toHaveLength(snapshot.categories.filter((c) => !c.disabled).length);
  });

  it("puts names that start with the text first", () => {
    const names = ask("categoryChoices", { text: "re" }).rows.map((r: { name: string }) => r.name);
    expect(names[0].toLowerCase().startsWith("re")).toBe(true);
    expect(names).not.toContain("Uncategorized");
  });
});

describe("tag choices", () => {
  it("offers to create a name that no tag has", () => {
    const [first] = snapshot.tags ?? [];
    expect(ask("tagChoices", { text: "#Cabin" }).create).toBe("Cabin");
    expect(ask("tagChoices", { text: first?.name.toUpperCase() }).create).toBeNull();
    expect(ask("tagChoices", { text: "x".repeat(31) }).problem).toBe("Use 30 characters or fewer");
  });
});

describe("transaction list", () => {
  it("holds back whole days past the limit and says more are left", () => {
    const all = ask("transactions");
    const some = ask("transactions", { limit: 20 });
    expect(some.more).toBe(true);
    expect(all.more).toBe(false);
    expect(some.groups).toEqual(all.groups.slice(0, some.groups.length));
    const count = some.groups.flatMap((g: { rows: unknown[] }) => g.rows).length;
    expect(count).toBeGreaterThanOrEqual(20);
    expect(count).toBeLessThan(40);
  });

  it("names each active filter", () => {
    const [category] = snapshot.categories;
    const query = {
      categoryIds: [category?.id],
      direction: "out",
      reviewed: false,
      from: "2026-01-02",
      to: "2026-02-03",
    };
    expect(ask("transactions", { query }).filters.chips).toEqual([
      { key: "categoryIds", label: category?.name },
      { key: "direction", label: "Out" },
      { key: "reviewed", label: "To review" },
      { key: "dates", label: "Jan 2 to Feb 3" },
    ]);
  });

  it("heads no group with an excepted part of a split", () => {
    const row = snapshot.transactions.find((t) => t.amountCents < -200 && !t.splits);
    const [left, kept] = snapshot.categories.filter((c) => c.kind === "expense");
    if (!row || !left || !kept) throw new Error("demo data");
    const split = {
      ...snapshot,
      transactions: [
        {
          ...row,
          categoryId: left.id,
          splits: [
            { id: `${row.id}-a`, categoryId: left.id, amountCents: -100 },
            { id: `${row.id}-b`, categoryId: kept.id, amountCents: row.amountCents + 100 },
          ],
        },
      ],
    };
    const view = views.transactions?.(
      { snapshot: split, today: DEMO_TODAY },
      { query: { exceptCategoryIds: [left.id] }, group: "category" },
    ) as { groups: { title: string }[]; total: unknown };
    expect(view.groups.map((g) => g.title)).toEqual([kept.name]);
  });

  it("counts the review queue the way the Review card does", () => {
    expect(ask("reviewCount").count).toBe(ask("review").count.value);
  });
});
