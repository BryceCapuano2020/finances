import { describe, expect, it } from "vitest";
import { idleCash } from "./idle-cash.ts";
import { account, emptySnapshot, withSnapshot } from "./testkit.ts";

const snapshotWith = (balance: number, buffer?: number) =>
  withSnapshot({
    accounts: [account({ id: "chk", balanceCents: balance })],
    ...(buffer === undefined ? {} : { bufferTargetCents: buffer }),
  });

describe("idleCash", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(idleCash(emptySnapshot())).toEqual([]);
  });

  it("emits nothing without a buffer setting", () => {
    expect(idleCash(snapshotWith(9000000))).toEqual([]);
  });

  it("flags cash above the buffer target and links to accounts", () => {
    const [insight] = idleCash(snapshotWith(3000000, 600000));
    expect(insight?.key).toBe("cash_savings:idle_cash:2026-12");
    expect(insight?.kind).toBe("cash_savings");
    expect(insight?.label).toBe("Idle cash");
    expect(insight?.link).toBe("/accounts");
    expect(insight?.title).toContain("$24,000");
    expect(insight?.subjectIds).toEqual(["chk"]);
    expect(insight?.figures).toEqual([
      { label: "Cash", cents: 3000000 },
      { label: "Buffer target", cents: 600000 },
      { label: "Idle", cents: 2400000 },
      { label: "Missed per month", cents: 8000 },
    ]);
  });

  it("does not flag cash exactly at the target", () => {
    expect(idleCash(snapshotWith(600000, 600000))).toEqual([]);
  });

  it("flags cash one cent above the target", () => {
    expect(idleCash(snapshotWith(600001, 600000))).toHaveLength(1);
  });

  it("ranks by missed yield", () => {
    expect(idleCash(snapshotWith(5000000, 600000))[0]?.severity).toBe("act");
    expect(idleCash(snapshotWith(900000, 600000))[0]?.severity).toBe("warn");
    expect(idleCash(snapshotWith(700000, 600000))[0]?.severity).toBe("info");
  });

  it("only counts cash accounts", () => {
    const snapshot = snapshotWith(3000000, 600000);
    snapshot.accounts = [account({ id: "inv", type: "investment", balanceCents: 3000000 })];
    expect(idleCash(snapshot)).toEqual([]);
  });
});
