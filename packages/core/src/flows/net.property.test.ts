import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { expandSplits, parentId } from "../splits/index.ts";
import { CATEGORIES, holds, snapshotArb, splitsOf } from "../testkit/snapshot.ts";
import { countedTransactions } from "./counted.ts";
import { netTransactions, pairedIds } from "./net.ts";

const total = (rows: Transaction[]) => rows.reduce((sum, t) => sum + t.amountCents, 0);

const noTransferKind = (snapshot: Snapshot): Snapshot => ({
  ...snapshot,
  categories: CATEGORIES.map((c) => (c.kind === "transfer" ? { ...c, kind: "expense" } : c)),
});

const kept = (snapshot: Snapshot) => {
  const paired = pairedIds(snapshot);
  return snapshot.transactions.filter((t) => !paired.has(t.id) && t.countAsSpending !== false);
};

describe("split lines", () => {
  it("sum to their parent", () => {
    holds(
      fc.tuple(fc.integer({ min: -50_000, max: 50_000 }), fc.array(fc.nat(), { maxLength: 4 })),
      ([amountCents, cuts]) => {
        const splits = splitsOf(amountCents, cuts);
        const parent = { id: "t", amountCents, splits } as Transaction;
        const lines = expandSplits([parent]);
        expect(total(lines)).toBe(amountCents);
        if (splits && splits.length > 1)
          expect(lines.every((l) => Math.sign(l.amountCents) === Math.sign(amountCents))).toBe(
            true,
          );
      },
      500,
    );
  });

  it("net to the same amount as the unsplit parent", () => {
    holds(snapshotArb, ({ snapshot }) => {
      // One account, so nothing pairs by itself: a split filed by hand is kept out of pairing.
      const plain = noTransferKind({
        ...snapshot,
        transactions: snapshot.transactions.map((t) => ({ ...t, accountId: "a0" })),
      });
      const unsplit = {
        ...plain,
        transactions: plain.transactions.map(({ splits: _, ...t }) => t),
      };
      const byParent = (rows: Transaction[]) => {
        const sums = new Map<string, number>();
        for (const t of rows)
          sums.set(parentId(t.id), (sums.get(parentId(t.id)) ?? 0) + t.amountCents);
        return sums;
      };
      expect(byParent(netTransactions(plain))).toEqual(byParent(netTransactions(unsplit)));
    });
  });
});

describe("paybacks", () => {
  it("reduce a charge's net and never take it below zero", () => {
    holds(snapshotArb, ({ snapshot }) => {
      const plain = noTransferKind(snapshot);
      const before = new Map(kept(plain).map((t) => [t.id, t.amountCents]));
      const charges = new Set(
        (plain.paybackLinks ?? [])
          .filter((l) => l.confirmed && before.has(l.paybackId))
          .map((l) => l.chargeId),
      );
      const net = new Map<string, number>();
      for (const t of netTransactions(plain))
        net.set(parentId(t.id), (net.get(parentId(t.id)) ?? 0) + t.amountCents);
      for (const id of charges) {
        const original = before.get(id);
        if (original === undefined) continue;
        const after = net.get(id) ?? 0;
        expect(after).toBeGreaterThanOrEqual(original);
        expect(after).toBeLessThanOrEqual(0);
      }
    });
  });

  it("never count twice", () => {
    holds(snapshotArb, ({ snapshot }) => {
      const plain = noTransferKind(snapshot);
      const net = total(netTransactions(plain));
      const original = total(kept(plain));
      expect(net).toBeLessThanOrEqual(original);
      if (!(plain.paybackLinks ?? []).some((l) => l.confirmed)) expect(net).toBe(original);
    });
  });
});

describe("hidden rows and transfers", () => {
  it("never count as spending", () => {
    holds(snapshotArb, ({ snapshot }) => {
      const paired = pairedIds(snapshot);
      for (const t of countedTransactions(snapshot, true)) {
        expect(t.countAsSpending).not.toBe(false);
        expect(t.categoryId).not.toBe("moves");
        expect(paired.has(parentId(t.id))).toBe(false);
      }
    });
  });

  it("leave the counted rows unchanged when added", () => {
    holds(fc.tuple(snapshotArb, fc.boolean()), ([{ snapshot }, transfer]) => {
      const extra: Transaction = {
        id: "extra",
        accountId: "a0",
        date: snapshot.asOf,
        amountCents: -987_654_321,
        merchant: "Extra",
        rawDescription: "EXTRA",
        categoryId: transfer ? "moves" : "food",
        notes: "",
        pending: false,
        reviewed: true,
        ...(transfer ? {} : { countAsSpending: false }),
      };
      const more = { ...snapshot, transactions: [...snapshot.transactions, extra] };
      expect(countedTransactions(more, true)).toEqual(countedTransactions(snapshot, true));
    });
  });
});
