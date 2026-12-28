import { describe, expect, it } from "vitest";
import { proposeEdits } from "./edits.ts";
import { householdCategories } from "./household.ts";
import { yearlyEntryCents } from "./overview.ts";
import { suggest } from "./suggest.ts";
import { entry, monthly, rows } from "./testkit.ts";

const TODAY = "2030-06-20";
const found = (history: ReturnType<typeof rows>, owned: ReturnType<typeof entry>[]) =>
  suggest(history, owned, TODAY, householdCategories);
const spring = (day: string) => [`2030-04-${day}`, `2030-05-${day}`, `2030-06-${day}`];

describe("what the owner's entries hide", () => {
  it("never suggests a cafe because a coffee subscription is confirmed", () => {
    const coffee = { categoryId: "coffee" };
    const box = entry({
      name: "Roast Box",
      amountCents: -1_800,
      anchor: "2030-01-20",
      cadence: monthly(20),
      ...coffee,
    });
    const history = [
      ...rows(spring("20"), -1_800, "Roast Box", coffee),
      ...rows(["2030-04-03", "2030-05-04", "2030-06-02"], -640, "Bean Harbor", coffee),
    ];
    expect(found(history, [box])).toEqual([]);
  });

  const oldGym = (over: Partial<ReturnType<typeof entry>> = {}) =>
    entry({
      name: "Old Gym",
      amountCents: -1_500,
      anchor: "2030-01-05",
      cadence: monthly(5),
      ...over,
    });
  const before = rows(["2030-01-04", "2030-02-04"], -1_500, "Old Gym");
  const names = (owned: ReturnType<typeof entry>) =>
    found([...before, ...rows(spring("05"), -1_500, "Streamly")], [owned]).map((e) => e.name);

  it("keeps a new subscription beside a dismissed entry with the same amount and day", () => {
    expect(names(oldGym({ state: "dismissed" }))).toEqual(["Streamly"]);
  });

  it("lists it beside a confirmed one only once it is turned down as a new name", () => {
    expect(names(oldGym())).toEqual([]);
    const dismissedEdits = [{ reason: "payee" as const, value: "streamly" }];
    expect(names(oldGym({ dismissedEdits }))).toEqual(["Streamly"]);
  });
});

describe("a payee the owner may mean", () => {
  const power = entry({
    name: "City Power",
    amountCents: -5_000,
    anchor: "2030-01-05",
    cadence: monthly(5),
  });

  it("is not offered after one unrelated charge", () => {
    const history = [
      ...rows(["2030-01-05"], -5_000, "City Power"),
      ...rows(["2030-06-05"], -5_000, "Corner Hardware"),
    ];
    expect(proposeEdits([power], history, TODAY).filter((e) => e.reason === "payee")).toEqual([]);
  });

  it("is offered, and not suggested again, when the names share their main words", () => {
    const history = rows(spring("05"), -5_200, "City Power and Light");
    expect(found(history, [power])).toEqual([]);
    expect(proposeEdits([power], history, TODAY)).toEqual([
      { entryId: "City Power", reason: "payee", payee: "City Power and Light" },
    ]);
  });
});

describe("the year ahead", () => {
  it("is nothing for an ended entry", () => {
    const ended = entry({ amountCents: -5_000, anchor: "2030-01-05", endsOn: "2030-03-05" });
    expect(yearlyEntryCents(ended, TODAY)).toBe(0);
    expect(yearlyEntryCents({ ...ended, endsOn: "2030-12-05" }, TODAY)).toBe(-60_000);
    expect(yearlyEntryCents({ ...ended, endsOn: TODAY }, TODAY)).toBe(0);
  });
});
