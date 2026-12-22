import {
  type DuplicatePair,
  type Duplicates,
  neverPostedIds,
  type Transaction,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { ledgerRoutes } from "../../../routes/ledger.ts";

interface ToolPair {
  keep_id: string;
  remove_id: string;
  confidence: "sure" | "likely" | "tied";
  added_by_hand?: boolean;
}

const day = (n: number) => new Date(Date.UTC(2030, 0, n)).toISOString().slice(0, 10);

const SOURCES = ["plaid", "monarch", "import", "manual"] as const;
const AMOUNTS = [-500, -900] as const;
const NAMES = ["Corner Market", "Harbor Books"] as const;

interface Household {
  rows: {
    source: (typeof SOURCES)[number];
    at: number;
    amount: number;
    merchant: string;
    pending: boolean;
  }[];
  ranges: [number, number][];
}

const household = (seed: number): Household => {
  let state = seed;
  const below = (n: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % n;
  };
  const one = <T>(list: readonly [T, ...T[]]) => list[below(list.length)] ?? list[0];
  return {
    rows: Array.from({ length: 6 + below(11) }, () => ({
      source: one(SOURCES),
      at: 1 + below(16),
      amount: one(AMOUNTS),
      merchant: one(NAMES),
      pending: below(4) === 0,
    })),
    ranges: Array.from({ length: below(3) }, () => [1 + below(20), below(9)]),
  };
};

const both = async ({ rows, ranges }: Household) => {
  const f = await writeFixture();
  await f.ledger.upsertAccounts([makeAccount({ id: "card", name: "Juniper", externalId: "x" })]);
  const made: Transaction[] = rows.map((r, i) =>
    makeTransaction({
      id: `${r.source}:${i}`,
      accountId: "card",
      date: day(r.at),
      amountCents: r.amount,
      merchant: r.merchant,
      pending: r.source === "plaid" && r.pending,
      categoryId: null,
    }),
  );
  await f.ledger.upsertTransactions(made);
  for (const [i, [start, length]] of ranges.entries())
    await f.db
      .prepare(
        `INSERT INTO statement_imports
           (id, account_id, start_date, end_date, opening_cents, closing_cents, created_at)
         VALUES (?, 'card', ?, ?, 0, 0, '2030-02-01T00:00:00Z')`,
      )
      .bind(`import:${i}`, day(start), day(start + length))
      .run();
  const route = (await (
    await ledgerRoutes(() => f.ledger).request("/duplicates")
  ).json()) as Duplicates;
  const outcome = await f.call("find_duplicates", { account: "Juniper", limit: 100 });
  if (!outcome.ok) throw new Error(outcome.error.message);
  const tool = (outcome.value as unknown as { pairs: ToolPair[] }).pairs;
  const key = (keep: string, remove: string, byHand?: boolean) =>
    `${keep} ${remove}${byHand ? " by hand" : ""}`;
  const listed = (pairs: DuplicatePair[]) =>
    pairs.map((p) => key(p.keepId, p.removeId, p.byHand)).sort();
  const told = (sure: boolean) =>
    tool
      .filter((p) => (p.confidence === "sure") === sure)
      .map((p) => key(p.keep_id, p.remove_id, p.added_by_hand))
      .sort();
  return {
    screen: {
      sure: listed(route.groups.flatMap((g) => g.pairs)),
      notSure: listed(route.groups.flatMap((g) => g.tied)),
    },
    tool: { sure: told(true), notSure: told(false) },
    likely: tool.filter((p) => p.confidence === "likely"),
  };
};

const plain = { merchant: "Corner Market" as const, pending: false, amount: -500 as const };

describe("find_duplicates follows the Duplicates screen", () => {
  it("never calls a hand-added pair sure, and says it was added by hand", async () => {
    const found = await both({
      rows: [
        { ...plain, source: "plaid", at: 10 },
        { ...plain, source: "manual", at: 10 },
        { ...plain, source: "monarch", at: 9, amount: -900 },
        { ...plain, source: "monarch", at: 20, amount: -900 },
      ],
      ranges: [],
    });
    expect(found.tool).toEqual({ sure: [], notSure: ["plaid:0 manual:1 by hand"] });
  });

  it("never calls a pair over the edge of the imported days sure", async () => {
    const found = await both({
      rows: [
        { ...plain, source: "monarch", at: 10 },
        { ...plain, source: "plaid", at: 11 },
        { ...plain, source: "plaid", at: 1, amount: -900 },
      ],
      ranges: [],
    });
    expect(found.tool).toEqual({ sure: [], notSure: ["plaid:1 monarch:0"] });
  });

  it("lists the same pairs as the screen over generated households", async () => {
    let pairs = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const found = await both(household(seed));
      expect(found.tool, `household ${seed}`).toEqual(found.screen);
      expect(found.likely).toEqual([]);
      pairs += found.screen.sure.length + found.screen.notSure.length;
    }
    expect(pairs).toBeGreaterThan(100);
  }, 60_000);
});

describe("a charge that never posted", () => {
  const seeded = async (later = true) => {
    const f = await writeFixture();
    await f.ledger.upsertAccounts([
      makeAccount({ id: "card", name: "Juniper", externalId: "x", source: "plaid" }),
    ]);
    const row = (id: string, n: number, amountCents: number, pending = false) =>
      makeTransaction({
        id,
        accountId: "card",
        date: day(n),
        amountCents,
        pending,
        categoryId: null,
      });
    await f.ledger.upsertTransactions([
      row("plaid:first", 1, -100),
      row("monarch:hold", 3, -500, true),
      row("plaid:other", 9, -500),
      ...(later ? [row("monarch:late", 12, -700)] : []),
    ]);
    return f;
  };

  it("is not offered as a duplicate, however wide the window", async () => {
    const f = await seeded();
    for (const window_days of [4, 7]) {
      const outcome = await f.call("find_duplicates", { account: "Juniper", window_days });
      if (!outcome.ok) throw new Error(outcome.error.message);
      expect((outcome.value as unknown as { pairs: ToolPair[] }).pairs).toEqual([]);
    }
  });

  const twins = async (later: boolean) => {
    const f = await seeded(later);
    const row = (id: string, n: number, pending: boolean) =>
      makeTransaction({
        id,
        accountId: "card",
        date: day(n),
        amountCents: -900,
        pending,
        categoryId: null,
      });
    await f.ledger.upsertTransactions([
      row("monarch:a", 4, true),
      row("monarch:b", 4, true),
      row("plaid:posted", 5, false),
    ]);
    const routes = ledgerRoutes(() => f.ledger);
    const offered = async () => (await (await routes.request("/duplicates")).json()) as Duplicates;
    const unposted = async () =>
      neverPostedIds(await f.ledger.snapshot("0000-01-01", "9999-12-31"));
    return { f, routes, offered, unposted };
  };

  it.each([
    ["inside the imported days", true],
    ["after the last imported row", false],
  ])("offers the twin that counts, with the charge %s", async (_, later) => {
    const { f, offered, unposted } = await twins(later);
    const never = await unposted();
    const [dead, counted] = never.has("monarch:a")
      ? ["monarch:a", "monarch:b"]
      : ["monarch:b", "monarch:a"];
    expect(never.has(dead)).toBe(true);
    const groups = (await offered()).groups.flatMap((g) => [...g.pairs, ...g.tied]);
    expect(groups.map((p) => p.removeId)).toEqual([counted]);
    const outcome = await f.call("find_duplicates", { account: "Juniper" });
    if (!outcome.ok) throw new Error(outcome.error.message);
    const tool = (outcome.value as unknown as { pairs: ToolPair[] }).pairs;
    expect(tool.map((p) => p.remove_id)).toEqual([counted]);
  });

  it("stays never posted after the twin that counts is merged", async () => {
    const { routes, offered, unposted } = await twins(true);
    const before = await unposted();
    const [pair] = (await offered()).groups.flatMap((g) => [...g.pairs, ...g.tied]);
    const merged = await routes.request("/duplicates/merge", {
      method: "POST",
      body: JSON.stringify({ pairs: [{ keepId: pair?.keepId, removeId: pair?.removeId }] }),
    });
    expect(merged.status).toBe(200);
    expect([...(await unposted())].sort()).toEqual([...before].sort());
  });
});

describe("one figure for a never posted charge", () => {
  const answers = async (held: boolean) => {
    const f = await writeFixture();
    await f.ledger.upsertAccounts([
      makeAccount({ id: "card", name: "Juniper", externalId: "x", source: "plaid" }),
    ]);
    const row = (id: string, n: number, amountCents: number, pending = false) =>
      makeTransaction({
        id,
        accountId: "card",
        date: day(n),
        amountCents,
        pending,
        merchant: "Harbor Fuel",
      });
    await f.ledger.upsertTransactions([
      row("plaid:first", 1, -100),
      ...(held ? [row("monarch:hold", 3, -10_000, true)] : []),
      row("plaid:fuel", 9, -4_300),
      row("plaid:last", 20, -700),
    ]);
    const value = async (tool: string, args: Record<string, unknown>) => {
      const outcome = await f.call(tool, args);
      if (!outcome.ok) throw new Error(outcome.error.message);
      return outcome.value as unknown as {
        total_cents: number;
        calendar: unknown;
        breakdown: unknown;
        spent_total_cents: number;
        rows: { id: string; count_as_spending?: boolean }[];
      };
    };
    const spending = await value("get_spending", { month: "2030-01" });
    const found = await value("search_transactions", { account: ["Juniper"] });
    const listed = (await (
      await ledgerRoutes(() => f.ledger).request("/transactions?account=card")
    ).json()) as Transaction[];
    const loaded = await f.ledger.snapshot(day(15), "9999-12-31");
    return {
      loaded,
      figures: {
        total: spending.total_cents,
        breakdown: spending.breakdown,
        calendar: spending.calendar,
        search: found.spent_total_cents,
      },
      rows: found.rows,
      listed,
    };
  };

  it("is left out of every assistant figure and tagged on its row", async () => {
    const without = await answers(false);
    const held = await answers(true);
    expect(held.figures).toEqual(without.figures);
    expect(held.rows.find((r) => r.id === "monarch:hold")?.count_as_spending).toBe(false);
  });

  it("is judged by the browser on a row the list pages in", async () => {
    const { listed, loaded } = await answers(true);
    const card = loaded.transactions.filter((t) => t.accountId === "card");
    expect(card.map((t) => t.id)).toEqual(["plaid:last"]);
    const never = neverPostedIds(loaded);
    expect(listed.filter((t) => never.has(t.id)).map((t) => t.id)).toEqual(["monarch:hold"]);
  });
});
