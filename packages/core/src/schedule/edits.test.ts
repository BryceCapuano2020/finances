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

  const risen = [
    ...rows(["2026-07-09", "2026-08-09", "2026-09-09"], -2000, "Streambox"),
    ...rows(["2026-10-09", "2026-11-09", "2026-12-09"], -3000, "Streambox"),
  ];

  it.each([
    ["confirmed", {}],
    ["dismissed", { state: "dismissed" as const }],
  ])("never offers a %s entry's new price as a second entry", (_, over) => {
    expect(suggest(risen, [{ ...bill, ...over }], TODAY)).toEqual([]);
  });

  it("offers a second charge from the payee that runs beside the first", () => {
    const beside = [
      ...rows(["2026-10-09", "2026-11-09", "2026-12-09"], -2000, "Streambox"),
      ...rows(["2026-10-20", "2026-11-20", "2026-12-20"], -6000, "Streambox"),
    ];
    expect(suggest(beside, [bill], TODAY)).toMatchObject([{ amountCents: -6000 }]);
  });

  it("offers a charge that starts long after an ended entry stopped", () => {
    const rejoined = [
      ...rows(["2026-01-09", "2026-02-09"], -2000, "Streambox"),
      ...rows(["2026-10-09", "2026-11-09", "2026-12-09"], -3000, "Streambox"),
    ];
    const ended = { ...bill, anchor: "2026-01-09", endsOn: "2026-02-09" };
    expect(suggest(rejoined, [ended], TODAY)).toMatchObject([{ amountCents: -3000 }]);
  });

  it("never ends an entry before its anchor", () => {
    const elsewhere = rows(["2026-07-01"], -500, "Corner Shop");
    expect(proposeEdits([bill], elsewhere, TODAY)).toEqual([
      { entryId: bill.id, reason: "ended", endsOn: bill.anchor },
    ]);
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

it("never offers a name with nothing to match on as the new one", () => {
  const bill = entry({ amountCents: -5000, anchor: "2026-06-01" });
  const history = [
    ...rows(["2026-11-01", "2026-12-01"], -5000, "***"),
    ...rows(["2026-12-02"], -5000, "NewCo"),
  ];
  expect(proposeEdits([bill], history, "2026-12-22")).toEqual([
    { entryId: bill.id, reason: "payee", payee: "NewCo" },
  ]);
});
