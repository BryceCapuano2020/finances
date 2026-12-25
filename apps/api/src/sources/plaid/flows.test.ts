import { addDays } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { d1Ledger } from "../../db/ledger.ts";
import type { PlaidApi } from "./client.ts";
import { investmentFlows, type PlaidInvestmentTransaction, syncFlows } from "./flows.ts";

const tx = (
  type: string,
  subtype: string,
  amount: number | null,
  quantity: number | null = 0,
): PlaidInvestmentTransaction => ({
  investment_transaction_id: `${type}-${subtype}`,
  account_id: "a1",
  date: "2030-10-05",
  amount,
  quantity,
  type,
  subtype,
});

const table: [string, string, number | null, number | null, number | null][] = [
  ["cash", "contribution", -500, 0, 50000],
  ["cash", "deposit", -20.25, 0, 2025],
  ["cash", "withdrawal", 100, 0, -10000],
  ["cash", "distribution", 40, 0, -4000],
  ["transfer", "transfer", 300, 3, 30000],
  ["transfer", "transfer", -300, -3, -30000],
  ["transfer", "transfer", null, 3, null],
  ["cash", "dividend", -5, 0, null],
  ["cash", "interest", -1, 0, null],
  ["cash", "qualified dividend", -2, 0, null],
  ["buy", "buy", 400, 5, null],
  ["buy", "dividend reinvestment", 4, 1, null],
  ["sell", "sell", -400, -5, null],
  ["fee", "account fee", 10, 0, null],
  ["cancel", "buy", 400, 5, null],
  ["transfer", "split", 0, 2, null],
  ["buy", "contribution", 500, 5, 50000],
  ["buy", "contribution", -500, -5, -50000],
  ["buy", "contribution", -500, 5, 50000],
  ["buy", "contribution", 500, -5, -50000],
  ["buy", "contribution", -500, 0, -50000],
  ["sell", "distribution", 200, -2, -20000],
  ["sell", "distribution", -200, -2, -20000],
  ["transfer", "transfer", -300, 0, 30000],
  ["transfer", "transfer", 300, null, -30000],
  ["transfer", "send", 40, -1, -4000],
];

const settled = (db: D1Database) =>
  db.exec("UPDATE plaid_account_listings SET deposits_first_checked_on = NULL");

// Syncs one page that holds these rows.
const sync = async (db: D1Database, rows: PlaidInvestmentTransaction[], today = "2030-10-31") => {
  const api: PlaidApi = async () =>
    ({ investment_transactions: rows, total_investment_transactions: rows.length }) as never;
  return syncFlows(api, db, "access", ["a1"], today);
};

it.each(table)(
  "%s / %s (amount %s, quantity %s) gives %s",
  async (type, subtype, amount, quantity, cents) => {
    const db = testD1();
    await sync(db, [tx(type, subtype, amount, quantity)]);
    const [flow] = await investmentFlows(db, "2030-10-01", "2030-10-31");
    expect(flow?.amountCents ?? null).toBe(cents);
  },
);

it("prefixes ids and stores flows idempotently in a date range", async () => {
  const db = testD1();
  const rows = [tx("cash", "contribution", -500), tx("cash", "withdrawal", 100)];
  await sync(db, rows);
  await sync(db, rows);
  const ids = await db
    .prepare("SELECT plaid_id, account_id FROM investment_flows ORDER BY plaid_id")
    .all();
  expect(ids.results[0]).toEqual({ plaid_id: "plaid:cash-contribution", account_id: "plaid:a1" });
  expect(await investmentFlows(db, "2030-10-01", "2030-10-31")).toHaveLength(2);
  expect(await investmentFlows(db, "2030-11-01", "2030-11-30")).toEqual([]);
});

describe("how far back deposits are known", () => {
  const TODAY = "2030-10-31";
  const WIDE = "2028-10-31";
  const paid = (account: string, date: string, id = date): PlaidInvestmentTransaction => ({
    ...tx("cash", "contribution", -10),
    investment_transaction_id: `${account}-${id}`,
    account_id: account,
    date,
  });

  const ACCOUNTS = `INSERT INTO accounts
    (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at)
    SELECT value, 'plaid', value, value, 'Bank', 'investment', 'ira', 0, '2030-01-01'
    FROM json_each('["plaid:a1","plaid:a2","plaid:b1"]')`;
  const bank = async () => {
    const db = testD1();
    await db.exec(ACCOUNTS);
    const asked: string[] = [];
    const run = (
      today: string,
      ids: string[],
      ...pages: (PlaidInvestmentTransaction[] | Error)[]
    ) => {
      let page = 0;
      const total = pages.reduce(
        (n, p) => n + (Array.isArray(p) ? p.length || (pages.length > 1 ? 1 : 0) : 1),
        0,
      );
      const api: PlaidApi = async (_, body) => {
        if (page === 0) asked.push((body as { start_date: string }).start_date);
        const rows = pages[page++] ?? [];
        if (rows instanceof Error) throw rows;
        return { investment_transactions: rows, total_investment_transactions: total } as never;
      };
      return syncFlows(api, db, "access", ids, today);
    };
    const known = async () =>
      Object.fromEntries(
        (
          await db
            .prepare("SELECT account_id, deposits_known_since AS d FROM plaid_account_listings")
            .all<{ account_id: string; d: string | null }>()
        ).results.map((r) => [r.account_id, r.d]),
      );
    return { db, asked, run, known };
  };
  const down = new Error("down");

  const checked = async (db: D1Database) =>
    (
      await db
        .prepare("SELECT deposits_checked_on AS d FROM plaid_account_listings")
        .all<{ d: string | null }>()
    ).results.map((r) => r.d);

  it("notes the last day the call worked, and keeps it while calls fail", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    for (const day of ["2030-11-01", "2030-11-07"])
      await expect(b.run(day, ["a1"], down)).rejects.toThrow("down");
    await expect(b.run("2030-11-08", ["a1"], [paid("a1", "2030-11-02")], down)).rejects.toThrow();
    expect(await checked(b.db)).toEqual([TODAY]);
    await b.run("2030-11-09", ["a1"], []);
    expect(await checked(b.db)).toEqual(["2030-11-09"]);
  });

  it("keeps two connections at one bank apart", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await expect(b.run("2030-11-30", ["b1"], down)).rejects.toThrow("down");
    await b.run("2030-12-31", ["b1"], [paid("b1", "2030-12-01")]);
    expect(await b.known()).toEqual({ "plaid:a1": "2030-10-05", "plaid:b1": "2030-12-01" });
    expect((await checked(b.db)).sort()).toEqual([TODAY, "2030-12-31"]);
  });

  it("is the day of the earliest row of any kind, never the day asked for", async () => {
    const b = await bank();
    const bought = { ...paid("a1", "2030-07-01", "buy"), type: "buy", subtype: "buy", quantity: 5 };
    await b.run(TODAY, ["a1", "a2"], [paid("a1", "2030-10-05"), bought]);
    expect(await b.known()).toEqual({ "plaid:a1": "2030-07-01", "plaid:a2": null });
  });

  it("starts anew when an answer does not reach back to the last good read", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await b.run("2031-02-08", ["a1"], [paid("a1", "2031-01-02")]);
    expect(await b.known()).toEqual({ "plaid:a1": "2031-01-02" });
    await b.run("2031-05-20", ["a1"], []);
    expect(await b.known()).toEqual({ "plaid:a1": null });
  });

  it("starts anew when a bank that holds two weeks was last read before them", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await b.run("2030-11-20", ["a1"], [paid("a1", "2030-11-10")]);
    expect(await b.known()).toEqual({ "plaid:a1": "2030-11-10" });
  });

  it("keeps the date through a long outage when the answer does reach back", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await b.run("2031-02-08", ["a1"], [paid("a1", "2030-10-05"), paid("a1", "2031-01-02")]);
    expect(await b.known()).toEqual({ "plaid:a1": "2030-10-05" });
  });

  it("asks once a sync, for a month, when an account has never had a deposit", async () => {
    const b = await bank();
    let calls = 0;
    const sync = async (today: string) => {
      const api: PlaidApi = async (_, body) => {
        calls += 1;
        b.asked.push((body as { start_date: string }).start_date);
        const rows = [paid("a1", today)];
        return { investment_transactions: rows, total_investment_transactions: 1 } as never;
      };
      await syncFlows(api, b.db, "access", ["a1", "a2"], today);
    };
    await sync(TODAY);
    await settled(b.db);
    await sync("2030-11-01");
    expect(calls).toBe(2);
    expect(b.asked).toEqual([WIDE, "2030-10-01"]);
  });

  it("moves earlier when the bank returns an older row", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await settled(b.db);
    await b.run("2030-11-01", ["a1"], [paid("a1", "2030-09-20")]);
    expect(await b.known()).toEqual({ "plaid:a1": "2030-09-20" });
  });

  it("writes no date for an account removed while the bank was answering", async () => {
    const b = await bank();
    const api: PlaidApi = async () => {
      await b.db.exec("DELETE FROM accounts WHERE id = 'plaid:a1'");
      const rows = [paid("a1", "2030-10-05")];
      return { investment_transactions: rows, total_investment_transactions: 1 } as never;
    };
    await syncFlows(api, b.db, "access", ["a1"], TODAY);
    expect(await b.known()).toEqual({});
  });

  it("stays unknown after a failed call, and the next one asks the whole way again", async () => {
    const b = await bank();
    await expect(b.run(TODAY, ["a1"], down)).rejects.toThrow("down");
    expect(await b.known()).toEqual({});
    await b.run(TODAY, ["a1"], []);
    expect(b.asked).toEqual([WIDE, WIDE]);
  });

  it("does not move later, and a failed spell is asked for again", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await expect(b.run("2030-12-31", ["a1"], down)).rejects.toThrow("down");
    await b.run("2030-11-20", ["a1"], [paid("a1", "2030-10-05")]);
    expect(b.asked.at(-1)).toBe("2028-11-20");
    expect(await b.known()).toEqual({ "plaid:a1": "2030-10-05" });
  });

  it.each([7, 14, 30, 31, 90])(
    "stays known through 120 good daily syncs with a row every %i days",
    async (every) => {
      const b = await bank();
      const rows = Array.from({ length: Math.ceil(850 / every) }, (_, i) =>
        paid("a1", addDays(WIDE, i * every)),
      );
      const seen = new Set<unknown>();
      for (let i = 0; i < 120; i++) {
        const today = addDays(TODAY, i);
        const from = i === 0 ? WIDE : addDays(today, -31);
        const answered = rows.filter((r) => r.date >= from && r.date <= today);
        await b.run(today, ["a1"], answered);
        if (i === 0) await settled(b.db);
        seen.add((await b.known())["plaid:a1"]);
      }
      expect([...seen]).toEqual([WIDE]);
    },
  );

  it("asks the whole way for an account with flows but no date yet", async () => {
    const b = await bank();
    await b.db
      .prepare(
        "INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES ('plaid:old', 'plaid:a1', '2030-10-01', 1)",
      )
      .run();
    await b.run(TODAY, ["a1"], []);
    expect(b.asked).toEqual([WIDE]);
  });

  it("gives an account added later its own two years", async () => {
    const b = await bank();
    await b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")]);
    await b.run("2030-11-30", ["a1", "a2"], [paid("a2", "2030-08-01")]);
    expect(b.asked.at(-1)).toBe("2028-11-30");
    expect(await b.known()).toEqual({ "plaid:a1": "2030-10-05", "plaid:a2": "2030-08-01" });
  });

  it("saves no page when a later one fails, so no gap hides behind a newer flow", async () => {
    const b = await bank();
    await expect(b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")], down)).rejects.toThrow("down");
    expect(await investmentFlows(b.db, "2030-10-01", TODAY)).toEqual([]);
  });

  it("fails on an answer that stops short of its own total, and is not set", async () => {
    const b = await bank();
    const short = b.run(TODAY, ["a1"], [paid("a1", "2030-10-05")], []);
    await expect(short).rejects.toThrow("stopped short");
    expect(await b.known()).toEqual({});
  });
});

describe("a row that cannot be told", () => {
  const known = async (db: D1Database) =>
    (await d1Ledger(db).depositsRead()).get("plaid:a1")?.depositsKnownSince;
  const account = async () => {
    const db = testD1();
    await db.exec(
      "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('plaid:a1','plaid','a1','IRA','B','investment','roth',0,'2030-10-31')",
    );
    return db;
  };
  const on = (
    date: string,
    type: string,
    subtype: string,
    amount: number | null,
    quantity = 0,
  ) => ({
    ...tx(type, subtype, amount, quantity),
    investment_transaction_id: `${type}-${subtype}-${date}`,
    date,
  });
  const early = on("2030-01-01", "cash", "dividend", -1);

  it.each([
    ["an unknown subtype", on("2030-10-05", "cash", "stock bonus", -5)],
    ["shares moved with no value", on("2030-10-05", "transfer", "transfer", 0, 3)],
    ["a deposit with no amount", on("2030-10-05", "cash", "contribution", null)],
    ["shares paid in with no value", on("2030-10-05", "buy", "contribution", 0, 3)],
  ])("starts the known deposits after %s", async (_, row) => {
    const db = await account();
    await sync(db, [early, row]);
    expect(await known(db)).toBe("2030-10-07");
    expect(await investmentFlows(db, "2030-01-01", "2030-12-31")).toEqual([]);
    await sync(db, [on("2030-10-20", "cash", "dividend", -1)]);
    expect(await known(db)).toBe("2030-10-07");
  });

  it.each([
    ["inside the account", on("2030-10-05", "cash", "dividend", -5)],
    ["moving nothing", on("2030-10-05", "cash", "stock bonus", 0)],
  ])("keeps the known deposits for a row %s", async (_, row) => {
    const db = await account();
    await sync(db, [early, row]);
    expect(await known(db)).toBe("2030-01-01");
  });

  const unclear = on("2030-10-05", "cash", "stock bonus", -5);

  it("stays out after the days read again no longer reach the row", async () => {
    const db = await account();
    await sync(db, [early, unclear]);
    const later = on("2030-10-06", "cash", "dividend", -1);
    await sync(db, [later], "2030-11-05");
    await sync(db, [on("2030-11-05", "cash", "dividend", -1)], "2030-12-05");
    expect(await known(db)).toBe("2030-10-07");
  });

  it("holds a pending row out only while the bank lists it as pending", async () => {
    const db = await account();
    const pending = on("2030-10-05", "cash", "pending credit", -5);
    await sync(db, [early, pending]);
    expect(await known(db)).toBe("2030-10-07");
    await sync(db, [on("2030-10-06", "cash", "deposit", -5)], "2030-11-01");
    expect(await known(db)).toBe("2030-01-01");
    expect(await investmentFlows(db, "2030-10-01", "2030-10-31")).toHaveLength(1);
  });

  it("asks again from the day of a row still pending", async () => {
    const db = await account();
    await sync(db, [on("2030-09-01", "cash", "pending debit", 5)]);
    await settled(db);
    const asked: unknown[] = [];
    const api: PlaidApi = async (_, body) => {
      asked.push(body.start_date);
      return { investment_transactions: [], total_investment_transactions: 0 } as never;
    };
    await syncFlows(api, db, "access", ["a1"], "2030-11-02");
    await syncFlows(api, db, "access", ["a1"], "2030-11-03");
    expect(asked).toEqual(["2030-09-01", "2030-10-03"]);
  });
});
