import { beforeEach, describe, expect, test } from "vitest";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const world = () => json(session.text());
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const form = (over: object = {}) => ({
  at: 1_900_000_000_000,
  seed: "11111111-2222-4333-8444-555555555555",
  income: false,
  amount: "12.50",
  merchant: "Stall",
  date: "",
  categoryId: "c1",
  account: "hand:a1",
  now: "",
  ...over,
});
const added = () =>
  world().transactions.filter((t: { merchant: string }) => t.merchant === "Stall");
const balance = (id: string) =>
  world().accounts.find((a: { id: string }) => a.id === id)?.balanceCents;

beforeEach(() => {
  session.close();
  const base = household({ categories: [category("c1")], transactions: [row("t1")] });
  const cash = {
    ...base.accounts[0],
    id: "hand:a1",
    name: "Cash",
    openedOn: "2030-01-01",
    balanceCents: 5000,
  };
  session.open(JSON.stringify({ ...base, accounts: [...base.accounts, cash] }), TODAY);
});

describe("adding by hand", () => {
  test("sends what web sends, then moves the row and the balance", () => {
    const made = edit("addEntry", form());
    expect(made.label).toBe("Added Stall");
    expect(made.reread).toBe(true);
    const [[method, path, body]] = sent(made) as [[string, string, Record<string, unknown>]];
    expect([method, path]).toEqual(["POST", "api/transactions"]);
    expect(body).toEqual({
      id: expect.stringMatching(/^hand:[0-9a-f-]{36}$/),
      account_id: "hand:a1",
      date: TODAY,
      amount_cents: -1250,
      merchant: "Stall",
      category_id: "c1",
    });
    session.confirm(made.token, [JSON.stringify({ changeId: "ch1" })]);
    expect(added()).toHaveLength(1);
    expect(balance("hand:a1")).toBe(3750);
  });

  test("adds once however often the same form is saved", () => {
    session.confirm(edit("addEntry", form()).token, ['{"changeId":"ch1"}']);
    session.confirm(edit("addEntry", form()).token, ['{"changeId":"ch1"}']);
    expect(added()).toHaveLength(1);
    expect(balance("hand:a1")).toBe(3750);
  });

  test("adds one row while older rows are held", () => {
    session.addOlder("{}", JSON.stringify([row("o1", { date: "2020-01-01" })]));
    const made = edit("addEntry", form());
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    const found = json(session.view("transactions", "{}"));
    const ids = found.groups.flatMap((g: { rows: { id: string }[] }) => g.rows.map((r) => r.id));
    expect(ids.filter((id: string) => id.startsWith("hand:"))).toHaveLength(1);
  });

  test("sends the same body again after a lost answer made the account", () => {
    const asked = form({ account: "new:other", now: "20" });
    const first = edit("addEntry", asked);
    const [[, , body]] = sent(first) as [[string, string, object]];
    session.revert(first.token);
    const reread = json(session.text());
    session.open(
      JSON.stringify({
        ...reread,
        accounts: [...reread.accounts, { ...reread.accounts[1], id: "hand:o1", name: "Other" }],
        transactions: [
          ...reread.transactions,
          row((body as { id: string }).id, { accountId: "hand:o1", merchant: "Stall" }),
        ],
      }),
      TODAY,
    );
    const again = edit("addEntry", asked);
    expect((sent(again)[0] as unknown[])[2]).toEqual(body);
    session.confirm(again.token, ['{"changeId":"ch1"}']);
    expect(added()).toHaveLength(1);
  });

  test("leaves nothing behind when the server refuses", () => {
    session.revert(edit("addEntry", form()).token);
    expect(added()).toHaveLength(0);
    expect(balance("hand:a1")).toBe(5000);
  });

  test("makes a new account holding what is left", () => {
    const made = edit("addEntry", form({ account: "new:other", now: "20" }));
    expect((sent(made)[0] as unknown[])[2]).toMatchObject({
      new_account: "other",
      balance_now_cents: 2000,
    });
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    expect(balance(added()[0].accountId)).toBe(2000);
  });

  test("undoes the row, the balance and a made account", () => {
    const made = edit("addEntry", form({ account: "new:other" }));
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    const accounts = world().accounts.length;
    const undone = edit("undo", { token: made.token });
    expect(sent(undone)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    session.confirm(undone.token, []);
    expect(added()).toHaveLength(0);
    expect(world().accounts).toHaveLength(accounts - 1);
  });

  test("refuses a form with no amount", () => {
    expect(edit("addEntry", form({ amount: "" })).error).toBe("Enter an amount");
    expect(added()).toHaveLength(0);
  });
});
