import { describe, expect, it } from "vitest";
import { type ProposedEdit, proposeEdits, suggest } from "./index.ts";
import { entry, monthly, rows } from "./testkit.ts";

const TODAY = "2026-12-21";
const bill = entry({
  name: "Streambox",
  amountCents: -2000,
  anchor: "2026-08-09",
  cadence: monthly(9),
});
const old = rows(["2026-08-09", "2026-09-09"], -2000, "Streambox");

describe("proposeEdits", () => {
  it("proposes a new price from the payment that showed it", () => {
    const raised = rows(["2026-10-09", "2026-11-09", "2026-12-09"], -3000, "Streambox");
    expect(proposeEdits([bill], [...old, ...raised], TODAY)).toEqual([
      { entryId: bill.id, reason: "amount", amountCents: -3000, since: "2026-10-09" },
    ]);
  });

  it("proposes an end after three missed dates, at the last paid one", () => {
    const end: ProposedEdit = { entryId: bill.id, reason: "ended", endsOn: "2026-09-09" };
    expect(proposeEdits([bill], old, TODAY)).toEqual([end]);
  });

  it("offers a new name as an edit, not as a new entry", () => {
    const history = [
      ...rows(["2026-08-09", "2026-09-09", "2026-10-09"], -2000, "Streambox"),
      ...rows(["2026-12-09"], -2000, "Boxstream Media"),
    ];
    expect(proposeEdits([bill], history, TODAY)).toEqual([
      { entryId: bill.id, reason: "payee", payee: "Boxstream Media" },
    ]);
    expect(suggest(history, [bill], TODAY)).toEqual([]);
  });

  it("reads no account or category on the entry as any", () => {
    const byHand = entry({
      name: "Harbor Rentals",
      amountCents: -100_000,
      accountId: null,
      anchor: "2026-07-01",
    });
    const categorised = { categoryId: "rent" };
    const history = [
      ...rows(["2026-07-01", "2026-08-01", "2026-09-01"], -100_000, "Harbor Rentals", categorised),
      ...rows(
        ["2026-10-01", "2026-11-01", "2026-12-01"],
        -100_000,
        "Harbor Rentals Online",
        categorised,
      ),
    ];
    expect(proposeEdits([byHand], history, TODAY)).toEqual([
      { entryId: byHand.id, reason: "payee", payee: "Harbor Rentals Online" },
    ]);
    expect(suggest(history, [byHand], TODAY)).toEqual([]);
  });

  it("changes nothing on the entry itself", () => {
    const before = structuredClone(bill);
    proposeEdits([bill], old, TODAY);
    expect(bill).toEqual(before);
  });

  it("says nothing about an entry paid as expected", () => {
    const history = rows(["2026-10-09", "2026-11-09", "2026-12-09"], -2000, "Streambox");
    expect(proposeEdits([bill], [...old, ...history], TODAY)).toEqual([]);
  });
});
