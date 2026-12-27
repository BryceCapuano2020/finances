import {
  addMonths,
  demoSnapshot,
  historyStart,
  monthOf,
  personSummary,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import * as session from "./session.ts";

const demo = demoSnapshot();
const today = demo.asOf;
const SURNAMES = [
  "Alder",
  "Birch",
  "Cedar",
  "Dogwood",
  "Elm",
  "Fir",
  "Ginkgo",
  "Hazel",
  "Ivy",
  "Juniper",
  "Koa",
  "Larch",
  "Maple",
  "Nutmeg",
  "Oak",
  "Pine",
];
const people = SURNAMES.map((surname, monthsAgo) => ({ name: `Ada ${surname}`, monthsAgo }));
const [template] = demo.transactions as [Transaction];
const paid = (name: string, month: number, cents: number): Transaction => ({
  ...template,
  id: `${name} ${month}`,
  accountId: "checking",
  date: `${addMonths(monthOf(today), -month)}-05`,
  amountCents: cents,
  merchant: name,
  rawDescription: `VENMO PAYMENT ${name.toUpperCase()}`,
  providerCategory: "",
  categoryId: "transfer",
  notes: "",
  pending: false,
});
const all: Snapshot = {
  ...demo,
  paybackLinks: [],
  transferPairs: [],
  transactions: [
    ...people.flatMap(({ name, monthsAgo }) =>
      Array.from({ length: monthsAgo + 1 }, (_, month) => paid(name, month, 1000 + month * 700)),
    ),
    paid("Corner Shop", 40, 100),
    paid("Ada Fir", 31, 900),
  ],
};
const loaded = windowed(all, historyStart(today));

type Page = {
  historyRead?: string;
  empty: string | null;
  more: boolean;
  figure: unknown;
  chart: { average: { value: string } | null } | null;
  visits: { opens: string }[];
};

const open = (snapshot: Snapshot) => session.open(JSON.stringify(snapshot), today);
const page = (id: string, params: object = {}): Page =>
  JSON.parse(session.view("personPage", JSON.stringify({ id, ...params })));
const ask = (retry = false) => JSON.parse(session.historyRequest(retry)).request;
const read = () => {
  ask();
  session.putHistory(JSON.stringify(all));
};
const average = (id: string) => page(id).chart?.average?.value ?? null;
const truth = (id: string) => {
  session.close();
  open(all);
  const value = average(id);
  expect(value === null).toBe(personSummary(all, id, today).averageInCents === null);
  session.close();
  open(loaded);
  return value;
};

beforeEach(() => {
  session.close();
  open(loaded);
});

describe("a person, with rows older than 30 months", () => {
  test.each(people)("first paid $monthsAgo months ago: the average of all rows", (person) => {
    const expected = truth(person.name);
    if (page(person.name).historyRead) {
      expect(average(person.name)).toBeNull();
      read();
    }
    expect(average(person.name)).toBe(expected);
  });

  test("Show all lists rows from before the loaded year", () => {
    expect(page("Ada Pine").historyRead).toBeUndefined();
    expect(page("Ada Pine").more).toBe(true);
    expect(page("Ada Pine", { all: true }).historyRead).toBe("loading");
    read();
    expect(page("Ada Pine", { all: true }).visits).toHaveLength(16);
  });

  test("the page stays while history loads, with everything but the average", () => {
    const waiting = page("Ada Hazel");
    expect(waiting).toMatchObject({ historyRead: "loading", chart: { average: null } });
    expect(waiting.visits).toHaveLength(8);
    expect(waiting.figure).not.toBeNull();
    expect(ask()).toEqual({ method: "GET", path: `api/snapshot?to=${today}` });
  });

  test("a failed read keeps the page without the average", () => {
    ask();
    session.putHistory("");
    const failed = page("Ada Hazel");
    expect(failed).toMatchObject({ historyRead: "failed", chart: { average: null } });
    expect(failed.visits).toHaveLength(8);
  });

  test("a person with no loaded rows says nothing until history is read", () => {
    expect(page("Nobody Here")).toMatchObject({ historyRead: "loading", empty: null, visits: [] });
    read();
    expect(page("Nobody Here")).toMatchObject({ historyRead: "ready", empty: "None" });
  });
});

describe("history read before the rows changed", () => {
  const added = paid("Ada Pine", 1, 4321);
  const fresh = { ...added, id: "fresh" };
  const gone = "Ada Pine 2";
  const changed: Snapshot = {
    ...all,
    transactions: [...all.transactions.filter((t) => t.id !== gone), fresh],
  };
  const opens = () => page("Ada Pine", { all: true }).visits.map((r) => r.opens);
  const reopen = () => {
    read();
    open(windowed(changed, historyStart(today)));
    ask();
    session.putHistory("");
  };

  test("shows a new payment from the loaded rows", () => {
    reopen();
    expect(page("Ada Pine", { all: true }).historyRead).toBe("stale");
    expect(opens()).toContain("fresh");
    expect(opens()).toContain("Ada Pine 15");
  });

  test("drops a row the loaded rows no longer hold", () => {
    reopen();
    expect(opens()).not.toContain(gone);
    expect(JSON.parse(session.view("transaction", JSON.stringify({ id: gone })))).toHaveProperty(
      "missing",
      expect.any(String),
    );
  });
});
