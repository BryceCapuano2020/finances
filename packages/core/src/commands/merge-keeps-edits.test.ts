import { describe, expect, it } from "vitest";
import type { ChangeRecord } from "../changes/types.ts";
import { OVERRIDE_COLUMNS } from "../sync/merge.ts";
import { ledgerRow, memoryStore } from "../sync/testkit.ts";
import { mergeTransactions } from "./merge-transactions.ts";

const KEEP = "plaid:keep";
const GONE = "monarch:gone";
const PAIRS = { pairs: [{ keep_id: KEEP, remove_id: GONE }] };

const override = (id: string, values: ChangeRecord) => ({ transaction_id: id, ...values });

const store = (gone: ChangeRecord = {}, keep: ChangeRecord | null = null, extra = {}) =>
  memoryStore({
    transactions: [
      ledgerRow({ id: KEEP, account_id: "bank" }),
      ledgerRow({ id: GONE, account_id: "old" }),
    ],
    transaction_overrides: [override(GONE, gone), ...(keep ? [override(KEEP, keep)] : [])],
    ...extra,
  });

const report = (s: ReturnType<typeof memoryStore>, raw: object = PAIRS) => {
  const parsed = mergeTransactions.parse(raw);
  if (!parsed.ok) throw new Error(parsed.error);
  const planned = mergeTransactions.plan(
    mergeTransactions.reads(parsed.value).map((r) => s.get(r.table, r.key)),
    parsed.value,
    "2030-04-01T00:00:00Z",
  );
  if (!planned.ok) throw new Error(planned.message);
  return planned.plan.report as unknown as {
    carried: string[];
    conflict?: ChangeRecord;
    more_conflicts?: ChangeRecord[];
  }[];
};

const kept = (s: ReturnType<typeof memoryStore>) =>
  s.get("transaction_overrides", { transaction_id: KEEP });

const conflictsOf = (s: ReturnType<typeof memoryStore>) => {
  const [first] = report(s);
  return [first?.conflict, ...(first?.more_conflicts ?? [])].flatMap((c) => (c ? [c.field] : []));
};

const EDITS: Record<string, [ChangeRecord, ChangeRecord]> = {
  count_as_spending: [{ count_as_spending: 0 }, { count_as_spending: 1 }],
  merchant: [{ merchant: "Juniper Cafe" }, { merchant: "Juniper Bar" }],
  date: [{ date: "2030-02-27" }, { date: "2030-02-26" }],
  reviewed: [{ reviewed: 1 }, { reviewed: 0 }],
};

describe("merge_transactions keeps the owner's edits", () => {
  for (const [name, [gone, other]] of Object.entries(EDITS)) {
    it(`carries ${name} and names it`, () => {
      const s = store(gone);
      expect(report(s)[0]?.carried).toContain(name);
      s.run(mergeTransactions, PAIRS);
      expect(kept(s)).toMatchObject(gone);
    });

    it(`keeps the kept row's ${name} and names the conflict`, () => {
      const s = store(gone, other);
      expect(conflictsOf(s)).toEqual([name]);
      s.run(mergeTransactions, PAIRS);
      expect(kept(s)).toMatchObject(other);
    });
  }

  it("names every conflict when several fields clash", () => {
    const all = Object.values(EDITS);
    const s = store(
      Object.assign({}, ...all.map(([a]) => a)),
      Object.assign({}, ...all.map(([, b]) => b)),
    );
    expect(conflictsOf(s).sort()).toEqual(Object.keys(EDITS).sort());
  });

  it("carries a category the owner set to nothing", () => {
    const s = store({ category_id: null, category_override: 1 });
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject({ category_id: null, category_override: 1 });
  });

  it("carries a hand-set category that matches the kept row's synced one", () => {
    const s = memoryStore({
      transactions: [
        ledgerRow({ id: KEEP, category_id: "dining" }),
        ledgerRow({ id: GONE, account_id: "old" }),
      ],
      transaction_overrides: [override(GONE, { category_id: "dining", category_override: 1 })],
    });
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject({ category_id: "dining", category_override: 1 });
  });

  it("leaves a kept row the owner marked unreviewed", () => {
    const s = store({}, { reviewed: 0 }, {});
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject({ reviewed: 0 });
  });

  it("names notes the owner cleared on one row", () => {
    const s = store({ notes: "lunch" }, { notes: "" });
    expect(conflictsOf(s)).toEqual(["notes"]);
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject({ notes: "" });
  });

  it("carries or names every override column", () => {
    const sample: ChangeRecord = {
      category_id: "gifts",
      category_override: 1,
      notes: "shared",
      reviewed: 1,
      count_as_spending: 0,
      merchant: "Juniper Cafe",
      date: "2030-02-27",
    };
    const columns = OVERRIDE_COLUMNS.filter((c) => c !== "transaction_id" && c !== "updated_at");
    expect(Object.keys(sample).sort()).toEqual([...columns].sort());
    const s = store(sample);
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject(sample);
  });

  it("tombstones an imported row", () => {
    const s = store();
    s.run(mergeTransactions, PAIRS);
    expect(s.get("removed_bank_rows", { transaction_id: GONE })).toMatchObject({
      account_id: "old",
    });
  });
});

describe("merge_transactions on messy rows", () => {
  it("merges two excluded rows and runs only once", () => {
    const s = store({ count_as_spending: 0 }, { count_as_spending: 0 });
    expect(conflictsOf(s)).toEqual([]);
    s.run(mergeTransactions, PAIRS);
    expect(kept(s)).toMatchObject({ count_as_spending: 0 });
    expect(() => s.plan(mergeTransactions, PAIRS)).toThrow("not found");
  });

  const links = (table: "payback_links" | "transfer_pairs", rows: [string, string, number][]) =>
    rows.map(([a, b, confirmed], i) => ({
      id: `l${i}`,
      ...(table === "payback_links" ? { charge_id: a, payback_id: b } : { out_id: a, in_id: b }),
      confirmed,
      dismissed: 0,
    }));

  const linked = (table: "payback_links" | "transfer_pairs", rows: [string, string, number][]) => {
    const s = memoryStore({
      transactions: [KEEP, GONE, "x", "y"].map((id) => ledgerRow({ id })),
      [table]: links(table, rows),
    });
    const ids = rows.map((_, i) => `l${i}`);
    const raw = {
      ...PAIRS,
      ...(table === "payback_links" ? { link_ids: ids } : { pair_ids: ids }),
    };
    return { s, raw };
  };

  it("keeps the confirmed link over a suggestion between the same rows", () => {
    const { s, raw } = linked("payback_links", [
      [KEEP, "x", 0],
      [GONE, "x", 1],
    ]);
    s.run(mergeTransactions, raw);
    expect(s.rows("payback_links")).toEqual([
      expect.objectContaining({ charge_id: KEEP, payback_id: "x", confirmed: 1 }),
    ]);
  });

  it("leaves a payback on one charge and names the other", () => {
    const { s, raw } = linked("payback_links", [
      ["x", KEEP, 1],
      ["y", GONE, 1],
    ]);
    expect(report(s, raw)[0]?.conflict).toMatchObject({ field: "payback" });
    s.run(mergeTransactions, raw);
    expect(s.rows("payback_links")).toEqual([
      expect.objectContaining({ charge_id: "x", payback_id: KEEP }),
    ]);
  });

  it("leaves a transfer row in one pair", () => {
    const { s, raw } = linked("transfer_pairs", [
      [KEEP, "x", 1],
      [GONE, "y", 1],
    ]);
    expect(report(s, raw)[0]?.conflict).toMatchObject({ field: "transfer" });
    s.run(mergeTransactions, raw);
    expect(s.rows("transfer_pairs")).toEqual([
      expect.objectContaining({ out_id: KEEP, in_id: "x" }),
    ]);
  });

  it("keeps two paybacks on one charge", () => {
    const { s, raw } = linked("payback_links", [
      [KEEP, "x", 1],
      [GONE, "y", 1],
    ]);
    s.run(mergeTransactions, raw);
    expect(s.rows("payback_links")).toHaveLength(2);
  });

  it("follows links when both ends are merged at once", () => {
    const s = memoryStore({
      transactions: [
        ledgerRow({ id: "plaid:c" }),
        ledgerRow({ id: "monarch:c" }),
        ledgerRow({ id: "plaid:p", amount_cents: 1_250 }),
        ledgerRow({ id: "monarch:p", amount_cents: 1_250 }),
      ],
      payback_links: [
        { id: "a", charge_id: "monarch:c", payback_id: "monarch:p", confirmed: 1, dismissed: 0 },
        { id: "b", charge_id: "plaid:c", payback_id: "plaid:p", confirmed: 0, dismissed: 0 },
      ],
    });
    s.run(mergeTransactions, {
      pairs: [
        { keep_id: "plaid:c", remove_id: "monarch:c" },
        { keep_id: "plaid:p", remove_id: "monarch:p" },
      ],
      link_ids: ["a", "b"],
    });
    expect(s.rows("payback_links")).toEqual([
      expect.objectContaining({ charge_id: "plaid:c", payback_id: "plaid:p", confirmed: 1 }),
    ]);
  });
});
