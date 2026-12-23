import { describe, expect, it } from "vitest";
import { spentInRange } from "../budget/spend.ts";
import type { PaybackLink, Transaction } from "../domain.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { countedTransactions } from "./counted.ts";

// Invented rows: a waiting charge is matched on what the bank says, never on what is left after a
// payback.
const row = (id: string, amountCents: number, over: Partial<Transaction> = {}) =>
  tx({
    id,
    amountCents,
    date: "2026-12-08",
    merchant: "Corner Cafe",
    categoryId: "dining",
    ...over,
  });
const link = (chargeId: string): PaybackLink => ({
  id: "l",
  chargeId,
  paybackId: "back",
  confirmed: true,
});
const home = (transactions: Transaction[], charge: string) =>
  withSnapshot({
    categories: [category({ id: "dining" })],
    accounts: [account({ id: "a1" })],
    transactions,
    paybackLinks: [link(charge)],
  });
const counted = (s: ReturnType<typeof home>) =>
  countedTransactions(s, true).map((t) => [t.id, t.amountCents]);
const spent = (s: ReturnType<typeof home>) => spentInRange(s, "2026-12-01", "2026-12-31");
const back = (cents: number) => row("back", cents, { merchant: "Friend", date: "2026-12-09" });

describe("a waiting charge next to a payback", () => {
  it.each(["2026-12-08", "2026-12-09"])(
    "stays when a payback nets a charge posted %s to its amount",
    (date) => {
      const rows = [
        row("waiting", -7173, { pending: true }),
        row("posted", -7504, { date }),
        back(331),
      ];
      const s = home(rows, "posted");
      expect(counted(s)).toEqual([
        ["waiting", -7173],
        ["posted", -7173],
      ]);
      expect(spent(s)).toBe(14346);
    },
  );

  it.each([
    ["partly", 331, -7173],
    ["in full", 7504, 0],
  ])("goes when its own posted charge is paid back %s", (_, paid, left) => {
    const rows = [row("waiting", -7504, { pending: true }), row("posted", -7504), back(paid)];
    expect(counted(home(rows, "posted"))).toEqual([["posted", left]]);
  });

  it("is counted once when the payback is linked to the waiting copy of a posted charge", () => {
    const rows = [row("waiting", -7504, { pending: true }), row("posted", -7504), back(331)];
    expect(spent(home(rows, "waiting"))).toBe(7173);
  });

  it("still nets when the payback is linked to its own waiting copy", () => {
    const venmo = { categoryId: null, providerCategory: "TRANSFER_IN_VENMO" };
    const paid = { ...back(331), ...venmo };
    const rows = [row("posted", -7504), { ...paid, id: "waiting", pending: true }, paid];
    const s = {
      ...home(rows, "posted"),
      paybackLinks: [{ ...link("posted"), paybackId: "waiting" }],
    };
    expect(counted(s)).toEqual([["posted", -7173]]);
  });

  it("nets a transfer payback linked to the waiting copy of a posted charge", () => {
    const moved = { ...back(331), categoryId: "xfer" };
    const rows = [row("waiting", -7504, { pending: true }), row("posted", -7504), moved];
    const s = home(rows, "waiting");
    s.categories.push(category({ id: "xfer", kind: "transfer" }));
    expect(counted(s)).toEqual([["posted", -7173]]);
  });
});
