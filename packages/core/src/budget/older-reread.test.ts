import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, Snapshot, Transaction } from "../domain.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { deletionNeedsReread, withoutTransactions } from "../flows/deletion.ts";
import { editWithEvidence } from "../flows/evidence.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { monthSpendByCategory, windowed } from "./older.ts";
import { editCrossesOlder, editMovesOlderTotals, type OlderEdit } from "./older-range.ts";

// All households are synthetic.

const FROM = "2031-01-01";
const MONTHS = ["2030-11", "2030-12", "2031-01", "2031-02"];

const household = (transactions: Transaction[], extra: Partial<Snapshot> = {}) =>
  withSnapshot({
    asOf: addDays(FROM, 55),
    accounts: [
      { id: "a", source: "plaid", name: "Checking", type: "checking" },
      { id: "b", source: "plaid", name: "Card", type: "credit" },
    ] as Account[],
    categories: [
      category({ id: "food" }),
      category({ id: "rent" }),
      category({ id: "pay", kind: "income" }),
      category({ id: "move", kind: "transfer" }),
    ],
    transactions,
    ...extra,
  });

const row = (id: string, on: number, amountCents: number, patch: Partial<Transaction> = {}) =>
  tx({
    id,
    date: addDays(FROM, on),
    amountCents,
    accountId: "a",
    categoryId: "food",
    merchant: "Shop",
    ...patch,
  });

const sums = (of: Snapshot) => [
  ...MONTHS.map((month) =>
    [false, true].map((pending) =>
      [...monthSpendByCategory(of, month, pending)].filter(([, cents]) => cents !== 0).sort(),
    ),
  ),
  ...MONTHS.slice(2).map((month) => {
    const { incomeCents, expenseCents } = cashFlow(of, `${month}-01`, `${month}-28`);
    return [incomeCents, expenseCents];
  }),
];

const changed = (of: Snapshot, id: string, patch: Partial<Transaction>): Snapshot => ({
  ...of,
  transactions: of.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});

const rent = { categoryId: "rent", categoryFromUser: true };

describe("an edit that changes what only the full history can work out", () => {
  const paired = household([
    row("older", -2, 500, { accountId: "b", categoryId: "move" }),
    row("charge", 0, -500),
  ]);

  it("is filing a loaded charge an older row was matched with", () => {
    const year = windowed(paired, FROM);
    expect(sums(changed(year, "charge", rent))).not.toEqual(sums(changed(paired, "charge", rent)));
    expect(editMovesOlderTotals(year, "charge", rent)).toBe(true);
  });

  it("is changing a loaded amount, which can make a new match", () => {
    const full = household([
      row("older", -1, 700, { accountId: "b", categoryId: "move" }),
      row("charge", 0, -500),
    ]);
    const year = windowed(full, FROM);
    const amount = { amountCents: -700 };
    expect(sums(changed(year, "charge", amount))).not.toEqual(
      sums(changed(full, "charge", amount)),
    );
    expect(editCrossesOlder(year, changed(year, "charge", amount))).toBe(true);
  });

  it("is confirming the category of a tied row", () => {
    const year = windowed(paired, FROM);
    const confirmed = { categoryFromUser: true };
    expect(editCrossesOlder(year, changed(year, "charge", confirmed))).toBe(true);
  });

  it("is an edit of a row linked back before the loaded year", () => {
    const linked = household([row("charge", -20, -500), row("back", 3, 500)], {
      paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "back", confirmed: true }],
    });
    const year = windowed(linked, FROM);
    expect(editMovesOlderTotals(year, "back", { countAsSpending: false })).toBe(true);
  });

  it("is dating a loaded row before the loaded year", () => {
    const year = windowed(household([row("old", -300, -7), row("new", 4, -500)]), FROM);
    expect(editMovesOlderTotals(year, "new", { date: "2030-03-06" })).toBe(true);
  });

  it.each([
    ["a loaded row nothing older touches is filed", "new", rent],
    ["such a row is deleted or split", "new", undefined],
    ["an older row only gets a note", "old", { notes: "x" }],
  ])("is not one when %s", (_, id, patch) => {
    const year = windowed(household([row("old", -300, -7), row("new", 4, -500)]), FROM);
    expect(editMovesOlderTotals(year, id, patch)).toBe(false);
  });
});

describe("a charge the owner linked as a transfer to an older row", () => {
  const full = household(
    [row("older", -2, 500), row("charge", 1, -500, { accountId: "b" }), row("back", 3, 500)],
    {
      transferPairs: [{ id: "t", outId: "charge", inId: "older", confirmed: true }],
      paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "back", confirmed: true }],
    },
  );

  it("does not take its payback in the loaded year", () => {
    const year = windowed(full, FROM);
    expect(sums(year)).toEqual(sums(full));
    expect(monthSpendByCategory(year, "2031-01").get("food")).toBe(-500);
  });

  it("reads again when the pair goes and a payback joins the same rows", () => {
    const ends = household([row("older", -2, 500), row("charge", 1, -500)], {
      transferPairs: [{ id: "t", outId: "charge", inId: "older", confirmed: true }],
      paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "older", confirmed: true }],
    });
    const year = windowed(ends, FROM);
    expect(editCrossesOlder(year, { ...year, transferPairs: [] })).toBe(true);
  });

  it("does not let its loaded side be matched again while the year is checked", () => {
    const linked = household(
      [
        row("out", -1, -500),
        row("in", 0, 500, { accountId: "b", categoryId: "move" }),
        row("first", 0, -500),
        row("second", 0, -500),
        row("older", -1, 500, {
          accountId: "b",
          providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
        }),
      ],
      { transferPairs: [{ id: "t", outId: "out", inId: "in", confirmed: true }] },
    );
    expect(sums(windowed(linked, FROM))).toEqual(sums(linked));
  });
});

describe("a row the older history had set aside", () => {
  const out = { providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
  const january = (of: Snapshot) => ({
    food: monthSpendByCategory(of, "2031-01").get("food") ?? 0,
    income: cashFlow(of, "2031-01-01", "2031-01-31").incomeCents,
  });

  it.each([
    {
      name: "does not leave food at -500 once the hidden row is filed",
      full: household([
        row("older", -1, 500),
        row("out", 0, -500, { accountId: "b", ...out }),
        row("back", 2, 500),
      ]),
      id: "out",
      patch: { categoryId: "food", categoryFromUser: true },
    },
    {
      name: "does not leave income at 500 once its partner is marked a transfer",
      full: household([
        row("older", -1, 500, { accountId: "b", categoryId: "move" }),
        row("card", 3, 500, { accountId: "b", categoryId: "pay", ...out }),
        row("chk", 1, -500, { categoryId: "pay" }),
      ]),
      id: "chk",
      patch: { categoryId: "move", categoryFromUser: true },
    },
  ])("$name", ({ full, id, patch }) => {
    const year = windowed(full, FROM);
    const shown = changed(year, id, patch);
    const history = changed(full, id, patch);
    const read = editCrossesOlder(year, shown) ? windowed(history, FROM) : shown;
    expect(january(read)).toEqual(january(history));
    expect(january(read)).toEqual({ food: 0, income: 0 });
  });
});

const days = fc.integer({ min: -9, max: 9 });

const anyRow = fc.record({
  imported: fc.boolean(),
  card: fc.boolean(),
  on: days,
  amountCents: fc.constantFrom(-500, 500, -300),
  pending: fc.boolean(),
  categoryId: fc.constantFrom("food", "move", "pay", null),
  providerCategory: fc.constantFrom("", "TRANSFER_OUT_ACCOUNT_TRANSFER", "TRANSFER_IN_OTHER"),
});

const anyHousehold = fc.array(anyRow, { minLength: 2, maxLength: 8 }).map((drawn) =>
  household(
    drawn.map(({ imported, card, on, amountCents, pending, ...rest }, i) =>
      row(`${imported ? "monarch" : "plaid"}:${i}`, on, amountCents, {
        ...rest,
        pending,
        accountId: card ? "b" : "a",
      }),
    ),
  ),
);

const anyEdit = fc.record({
  kind: fc.constantFrom(
    "file",
    "hide",
    "show",
    "date",
    "split",
    "amount",
    "delete",
    "payback",
    "transfer",
    "unlink",
  ),
  pick: fc.nat(100),
  other: fc.nat(100),
  on: days,
  categoryId: fc.constantFrom("food", "rent", "pay", "move"),
});

type Edit = typeof anyEdit extends fc.Arbitrary<infer T> ? T : never;

const linksOf = (of: Snapshot) => [
  ...(of.paybackLinks ?? []).map((l) => [l.chargeId, l.paybackId]),
  ...(of.transferPairs ?? []).map((p) => [p.outId, p.inId]),
];

const applied = (
  history: Snapshot,
  t: Transaction,
  u: Transaction,
  { kind, on, categoryId }: Edit,
) => {
  const patch: OlderEdit | undefined =
    kind === "file"
      ? { categoryId, categoryFromUser: true }
      : kind === "hide"
        ? { countAsSpending: false }
        : kind === "show"
          ? { countAsSpending: true }
          : kind === "date"
            ? { date: addDays(FROM, on) }
            : undefined;
  const linked = new Set(linksOf(history).flat());
  const free = !linked.has(t.id) && !linked.has(u.id) && t.amountCents < 0 && u.amountCents > 0;
  const link = { id: `${t.id}>${u.id}`, confirmed: true };
  const edit = (of: Snapshot): Snapshot => {
    if (kind === "delete") return withoutTransactions(of, new Set([t.id]));
    if (kind === "payback" && free)
      return {
        ...of,
        paybackLinks: [...(of.paybackLinks ?? []), { ...link, chargeId: t.id, paybackId: u.id }],
      };
    if (kind === "transfer" && free)
      return {
        ...of,
        transferPairs: [...(of.transferPairs ?? []), { ...link, outId: t.id, inId: u.id }],
      };
    if (kind === "unlink") return { ...of, paybackLinks: [], transferPairs: [] };
    if (kind === "payback" || kind === "transfer") return of;
    if (kind === "amount") return changed(of, t.id, { amountCents: u.amountCents });
    const splits =
      on % 2
        ? [{ categoryId, amountCents: t.amountCents }]
        : [
            { categoryId, amountCents: t.amountCents + 200 },
            { categoryId: "food", amountCents: -200 },
          ];
    return changed(of, t.id, (patch as Partial<Transaction> | undefined) ?? { splits });
  };
  const ids = ["unlink", "payback", "transfer"].includes(kind) ? [] : [t.id];
  return { edit, ids, patch };
};

it("adds up as the full history does after any edit, once the new read is in", () => {
  fc.assert(
    fc.property(anyHousehold, fc.array(anyEdit, { maxLength: 4 }), (start, edits) => {
      let history = start;
      let year = windowed(start, FROM);
      expect(sums(year)).toEqual(sums(history));
      for (const drawn of edits) {
        const t = history.transactions[drawn.pick % history.transactions.length];
        const u = history.transactions[drawn.other % history.transactions.length];
        if (!t || !u) continue;
        const { edit, ids, patch } = applied(history, t, u, drawn);
        const loaded = editWithEvidence(year, edit);
        const reread =
          editCrossesOlder(year, loaded) ||
          ids.some((id) => editMovesOlderTotals(year, id, patch)) ||
          (drawn.kind === "delete" && deletionNeedsReread(year, t.id));
        history = edit(history);
        year = reread ? windowed(history, FROM) : loaded;
        expect(sums(year)).toEqual(sums(history));
      }
    }),
    { numRuns: 20_000 },
  );
}, 600_000);

describe("an edit that changes what bills took from the older totals", () => {
  const bill = { id: "box", categoryId: "food" } as NonNullable<Snapshot["schedule"]>[number];
  const loaded = windowed(
    household([row("old", -10, -4000), row("new", 3, -2000)], { schedule: [bill] }),
    FROM,
  );
  const fixed = (id: string) =>
    loaded.categories.map((c) => (c.id === id ? { ...c, variability: "fixed" as const } : c));

  it("reads again when the schedule changes", () => {
    expect(editCrossesOlder(loaded, { ...loaded, schedule: [] })).toBe(true);
  });

  it("reads again when a category becomes fixed or stops being fixed", () => {
    const after = { ...loaded, categories: fixed("food") };
    expect([editCrossesOlder(loaded, after), editCrossesOlder(after, loaded)]).toEqual([
      true,
      true,
    ]);
  });

  it("keeps the totals when a category is only renamed", () => {
    const categories = loaded.categories.map((c) => ({ ...c, name: `${c.name}!` }));
    expect(editCrossesOlder(loaded, { ...loaded, categories })).toBe(false);
  });

  it("keeps a snapshot that holds no older totals", () => {
    const whole = household([row("new", 3, -2000)], { schedule: [bill] });
    expect(editCrossesOlder(whole, { ...whole, schedule: [] })).toBe(false);
  });
});
