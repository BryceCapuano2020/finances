import { describe, expect, it } from "vitest";
import { dining, ledger } from "../budget/fixtures.ts";
import { account, tx } from "../insights/testkit.ts";
import { reviewQueueIn } from "./month.ts";
import { reviewQueue } from "./queue.ts";

const s = ledger({
  accounts: [account({ id: "a1" })],
  categories: [dining],
  transactions: [
    tx({ id: "n1", date: "2026-11-30", reviewed: false, amountCents: -500 }),
    tx({ id: "d1", date: "2026-12-01", reviewed: false, amountCents: -500 }),
    tx({ id: "d2", date: "2026-12-09", reviewed: false, amountCents: -700 }),
  ],
});

describe("reviewQueueIn", () => {
  it("keeps only items dated in the month", () => {
    expect(reviewQueueIn(s, "2026-12").map((i) => i.transaction.id)).toEqual(["d2", "d1"]);
    expect(reviewQueueIn(s, "2026-11").map((i) => i.transaction.id)).toEqual(["n1"]);
  });

  it("is the whole queue without a month", () => {
    expect(reviewQueueIn(s)).toEqual(reviewQueue(s));
  });
});
