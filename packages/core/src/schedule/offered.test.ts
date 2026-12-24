import { describe, expect, it } from "vitest";
import { scheduleRefresh } from "../commands/schedule-refresh.ts";
import { monthEnd, monthOf } from "../dates.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import type { Transaction } from "../domain.ts";
import { proposeEdits, scheduleView, suggest } from "./index.ts";
import { entry, monthly, rows } from "./testkit.ts";

const TODAY = "2031-05-20";
const owned = entry({
  name: "Streambox",
  amountCents: -2_000,
  anchor: "2030-09-09",
  cadence: monthly(9),
});
const old = rows(["2030-09-09", "2030-10-09", "2030-11-09", "2030-12-09"], -2_000, "Streambox");
const renamed = rows(
  ["2031-02-09", "2031-03-09", "2031-04-09", "2031-05-09"],
  -2_000,
  "Vidbox Plus",
  { providerCategory: "ENTERTAINMENT_TV_AND_MOVIES" },
);
const history = [...old, ...renamed];
const listed = (entries: (typeof owned)[]) =>
  suggest(history, entries, TODAY).flatMap((e) => e.payees);

describe("a new payee offered as an edit", () => {
  it("is not listed as a suggestion too", () => {
    expect(proposeEdits([owned], history, TODAY)).toMatchObject([
      { reason: "payee", payee: "Vidbox Plus" },
    ]);
    expect(listed([owned])).not.toContain("Vidbox Plus");
  });

  it("may be suggested once the offer is turned down", () => {
    const dismissedEdits = [{ reason: "payee" as const, value: "vidbox plus" }];
    expect(listed([{ ...owned, dismissedEdits }])).toContain("Vidbox Plus");
  });
});

describe("a bill never paid under its own name", () => {
  const added = entry({
    id: "manual:water",
    name: "Water Works",
    amountCents: -6_250,
    accountId: null,
    anchor: DEMO_TODAY,
    cadence: monthly(10),
  });
  const offers = (bill: typeof added, transactions: Transaction[], today: string) => {
    const month = monthOf(today);
    const range = { from: `${month}-01`, to: monthEnd(month) };
    const view = scheduleView([bill], transactions, range, today, []);
    const onScreen = view.rows.bills.flatMap((r) => r.edits);
    expect(onScreen).toEqual(proposeEdits([bill], transactions, today, []));
    return onScreen.filter((e) => e.reason === "payee");
  };

  it("is not offered a restaurant near in amount and date as its new name", () => {
    expect(offers(added, demoSnapshot().transactions, DEMO_TODAY)).toEqual([]);
  });

  it("is still offered a name that shares its main words", () => {
    const water = rows(["2031-03-10", "2031-04-10", "2031-05-10"], -2_000, "Streambox Media");
    const typed = { ...owned, name: "Streambox", payees: ["Streambox"] };
    expect(offers(typed, water, TODAY)).toMatchObject([{ payee: "Streambox Media" }]);
  });

  it("keeps the offer for a bill made from one charge", () => {
    const one = rows(["2030-12-09"], -2_000, "Streambox");
    expect(offers(owned, [...one, ...renamed], TODAY)).toMatchObject([{ payee: "Vidbox Plus" }]);
  });

  it("makes no offer when its own payments are older than the rows it is given", () => {
    expect(offers(owned, renamed, TODAY)).toEqual([]);
    expect(offers(owned, history, TODAY)).toMatchObject([{ payee: "Vidbox Plus" }]);
  });

  it("judges alike however far back the rows it is given reach", () => {
    const stale = rows(["2029-04-09"], -2_000, "Streambox");
    expect(offers(owned, [...stale, ...renamed], TODAY)).toEqual([]);
  });

  it("counts a payment under a longer form of its name", () => {
    const longer = rows(["2030-11-09", "2030-12-09"], -2_000, "Streambox Media");
    expect(offers(owned, [...longer, ...renamed], TODAY)).toMatchObject([{ payee: "Vidbox Plus" }]);
  });

  it("does not have a new landlord listed beside the rent it may be paying", () => {
    const rent = entry({
      ...owned,
      id: "rent",
      name: "Rent",
      payees: ["Rent"],
      categoryId: "rent",
    });
    const landlord = rows(
      renamed.map((t) => t.date),
      -2_000,
      "Maple Mgmt",
      { categoryId: "rent" },
    );
    expect(offers(rent, landlord, TODAY)).toEqual([]);
    expect(suggest(landlord, [rent], TODAY)).toEqual([]);
  });

  it("is judged by sync from the same rows as the screen", () => {
    const moved = old.map((t) => ({ ...t, providerCategory: "TRANSFER_OUT_OTHER" }));
    const all = [...moved, ...renamed];
    expect(offers(owned, all, TODAY)).toMatchObject([{ payee: "Vidbox Plus" }]);
    const snapshot = { ...demoSnapshot(), transactions: all, categories: [] };
    expect(scheduleRefresh(snapshot, [owned], TODAY).save).toEqual([]);
  });

  it("does not count money coming in from that name as a payment", () => {
    const refund = rows(["2030-12-09"], 2_000, "Streambox");
    expect(offers(owned, [...refund, ...renamed], TODAY)).toEqual([]);
  });
});
