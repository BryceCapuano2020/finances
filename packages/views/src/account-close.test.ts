import { demoSnapshot, type Snapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { account } from "./account.ts";
import { accountClose } from "./account-close.ts";

const demo = demoSnapshot();

const made = (rest: number, part = true, changes: object = {}) => {
  const snapshot: Snapshot = {
    ...demo,
    accounts: demo.accounts.map((a) => {
      if (a.id === "brokerage")
        return { ...a, source: "monarch", balanceCents: rest, ...changes } as typeof a;
      if (a.id === "ira" && part)
        return { ...a, partOf: "brokerage", partCents: 5_000_000, partOn: "2026-11-01" };
      return a;
    }),
  };
  return { snapshot, today: snapshot.asOf };
};

type Close = {
  closing: {
    figures: { label: string; value: string; tone: string | null }[];
    confirm: string;
  } | null;
};
const close = (context: ReturnType<typeof made>) =>
  accountClose(context, { id: "brokerage" }) as Close;
type Page = {
  account: { closable: boolean; balanceLabel: string; closed: string | null } | null;
};
const page = (context: ReturnType<typeof made>) =>
  account(context, { id: "brokerage", demo: true }) as Page;
const dollars = (text: string) => Number(text.replace(/[$,+]/g, ""));

describe("closing an imported account by hand", () => {
  test("shows net worth now, after and the change, which add up as shown", () => {
    const view = close(made(2_000_049)).closing;
    expect(view?.figures.map((f) => f.label)).toEqual(["Now", "After", "Change"]);
    const [now, after, change] = (view?.figures ?? []).map((f) => dollars(f.value));
    expect((after ?? 0) - (now ?? 0)).toBe(change);
    expect(view?.figures[2]).toMatchObject({ value: "-$20,000", tone: "caution" });
    expect(view?.confirm).toBe("Confirm close -$20,000");
  });

  test("a debt closing raises net worth", () => {
    const view = close(made(-300_000)).closing;
    expect(view?.figures[2]).toMatchObject({ value: "+$3,000", tone: "in" });
  });

  test("names no amount and no change when the rest rounds to nothing", () => {
    const view = close(made(49)).closing;
    expect(view?.figures.map((f) => f.label)).toEqual(["Now", "After"]);
    expect(view?.confirm).toBe("Confirm close");
  });

  test("is offered only for an imported account with a part taken", () => {
    expect(page(made(100)).account?.closable).toBe(true);
    expect(page(made(100, false)).account?.closable).toBe(false);
    expect(close(made(100, false)).closing).toBeNull();
    expect(close(made(100, true, { source: "plaid" })).closing).toBeNull();
    expect(close(made(100, true, { closedOn: "2026-12-01" })).closing).toBeNull();
  });

  test("a closed one shows no holdings or returns, and reads neither, as on web", () => {
    const read = (changes: object, demo: boolean) =>
      account(made(100, true, changes), { id: "brokerage", demo }) as {
        reads: { key: string }[];
        account: { holdings: unknown[]; holdingsNote: string | null; returns: unknown };
      };
    const shut = { closedOn: "2026-12-01", holdingsMissed: "loading" };
    const open = read({}, true).account;
    expect(open.holdings.length).toBeGreaterThan(0);
    expect(open.returns).not.toBeNull();
    expect(read(shut, true).account).toMatchObject({
      holdings: [],
      holdingsNote: null,
      returns: null,
    });
    expect(read(shut, false).reads.length).toBeLessThan(read({}, false).reads.length);
  });

  test("the page of a closed one stays and says what was left", () => {
    expect(page(made(100, true, { closedOn: "2026-12-01" })).account).toMatchObject({
      closable: false,
      balanceLabel: "Left when closed",
      closed: "Dec 1",
    });
    expect(page(made(100)).account).toMatchObject({ balanceLabel: "Balance", closed: null });
    expect(page(made(100, false, { closedOn: "2026-12-01" })).account).toBeNull();
  });
});
