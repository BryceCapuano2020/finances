import type { Snapshot, Transaction } from "../domain.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";

const DAY_MS = 86_400_000;
const START = Date.UTC(2025, 0, 1);
const isoDay = (n: number): string =>
  new Date(START + (n % 700) * DAY_MS).toISOString().slice(0, 10);

// Synthetic ledger: spending, transfer pairs, person credits and paybacks, unreviewed rows.
export const bigSnapshot = (count: number): Snapshot => {
  const transactions: Transaction[] = [];
  for (let i = 0; i < count; i += 1) {
    const day = Math.floor(i / 30);
    const kind = i % 10;
    if (kind === 0 || kind === 1) {
      const cents = 1000 + (i % 400) * 25;
      transactions.push(
        tx({
          id: `t${i}`,
          date: isoDay(day),
          accountId: "chk",
          amountCents: -cents,
          categoryId: "xfer",
          merchant: "Move",
          reviewed: true,
        }),
        tx({
          id: `u${i}`,
          date: isoDay(day + 1),
          accountId: "card",
          amountCents: cents,
          categoryId: "xfer",
          merchant: "Move",
          reviewed: true,
        }),
      );
    } else if (kind === 2) {
      transactions.push(
        tx({
          id: `t${i}`,
          date: isoDay(day),
          accountId: "chk",
          amountCents: 1000 + (i % 50) * 100,
          merchant: `Friend ${i % 40} Smith`,
          rawDescription: "Venmo from Friend dinner",
          categoryId: null,
          reviewed: false,
        }),
      );
    } else {
      transactions.push(
        tx({
          id: `t${i}`,
          date: isoDay(day),
          accountId: i % 2 ? "chk" : "card",
          amountCents: -(1000 + (i % 400) * 25),
          merchant: `Shop ${i % 300}`,
          categoryId: `cat${i % 12}`,
          reviewed: i % 5 !== 0,
        }),
      );
    }
  }
  return withSnapshot({
    asOf: isoDay(700),
    accounts: [
      account({ id: "chk", institution: "Venmo Bank" }),
      account({ id: "card", type: "credit", institution: "Card Co" }),
    ],
    categories: [
      category({ id: "xfer", kind: "transfer" }),
      ...Array.from({ length: 12 }, (_, i) =>
        category({ id: `cat${i}`, group: `G${i % 4}`, variability: "flexible" }),
      ),
    ],
    transactions,
    paybackLinks: transactions
      .filter((t) => t.amountCents < 0 && t.categoryId?.startsWith("cat"))
      .slice(0, 2000)
      .map((t, i) => ({ id: `l${i}`, chargeId: t.id, paybackId: `t${i}`, confirmed: true })),
  });
};
