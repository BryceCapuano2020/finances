import { describe, expect, it } from "vitest";
import { proposeEdits, suggest } from "./index.ts";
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
