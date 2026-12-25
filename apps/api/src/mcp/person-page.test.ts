import { personRows, personSummary, type Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { type Grant, SOME, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { getSpending } from "./tools/read/spending.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);
const NAME = "Avery Quill";

const venmo = (id: string, date: string, extra: Partial<Transaction> = {}) =>
  makeTransaction({
    id,
    date,
    merchant: "Venmo",
    rawDescription: `Venmo ${NAME}`,
    amountCents: -1234,
    ...extra,
  });

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions([
    venmo("v1", "2029-10-05"),
    venmo("v2", "2029-11-05", { amountCents: 500 }),
    venmo("v3", "2029-12-05"),
    venmo("v4", "2030-01-05", { accountId: "a2", amountCents: -9000 }),
    venmo("v5", "2028-01-05"),
    makeTransaction({ id: "no", merchant: NAME, rawDescription: "CARD PURCHASE" }),
  ]);
  const ctx = (grant: Grant) => testContext({ db: f.db, now: NOW, ...grant }).ctx;
  const figures = async (args: object, grant: Grant = {}) =>
    (await call(getSpending, args, ctx(grant))).data as any;
  const search = async (args: object, grant: Grant = {}) =>
    (await call(searchTransactions, args, ctx(grant))).data as any;
  const whole = async () => f.ledger.snapshot("0000-01-01", TODAY);
  return { f, figures, search, whole };
};

const ids = (out: any) => out.rows.map((r: { id: string }) => r.id);

describe("a person's page", () => {
  it("gives the figures of the page", async () => {
    const { figures, whole } = await setup();
    const page = personSummary(await whole(), NAME, TODAY);
    const out = (await figures({ person: " avery  quill " })).person_page;
    expect(page.outCents).toBeGreaterThan(0);
    expect(out).toEqual({
      in_cents: page.inCents,
      out_cents: page.outCents,
      net_cents: page.netCents,
      average_in_cents: page.averageInCents,
      average_out_cents: page.averageOutCents,
      months: page.months.map((m) => ({
        month: m.month,
        in_cents: m.inCents,
        out_cents: m.outCents,
      })),
    });
  });

  it("lists the page's rows, by the rule that names a person and not by text", async () => {
    const { search, whole } = await setup();
    const rows = personRows(await whole(), NAME).map((t) => t.id);
    expect(rows).toContain("v5");
    expect(rows).not.toContain("no");
    expect(ids(await search({ person: NAME }))).toEqual(rows);
    expect(ids(await search({ person: NAME, from: "2029-12-01" }))).toEqual(["v4", "v3"]);
  });

  it("ignores the person when ids are asked for", async () => {
    const { search } = await setup();
    expect(ids(await search({ person: NAME, ids: ["no"] }))).toEqual(["no"]);
  });

  it("shows a limited connection only its own accounts' rows", async () => {
    const { figures, search } = await setup();
    expect(ids(await search({ person: NAME }, SOME))).not.toContain("v4");
    const out = (await figures({ person: NAME }, SOME)).person_page;
    expect(JSON.stringify(out)).not.toContain("9000");
  });

  it("averages only after three complete months, for every connection", async () => {
    const { f, figures } = await setup();
    await f.ledger.upsertTransactions(
      ["2029-12-05", "2030-01-05"].map((d) =>
        venmo(`n${d}`, d, { rawDescription: "Venmo Sam Lee" }),
      ),
    );
    for (const grant of [{}, SOME]) {
      const young = (await figures({ person: "Sam Lee" }, grant)).person_page;
      expect(young).toMatchObject({ average_in_cents: null, average_out_cents: null });
      const old = (await figures({ person: NAME }, grant)).person_page;
      expect(old.average_out_cents).toBeGreaterThan(0);
    }
    await f.ledger.upsertTransactions([
      venmo("n0", "2029-10-05", { rawDescription: "Venmo Sam Lee" }),
    ]);
    for (const grant of [{}, SOME]) {
      const page = (await figures({ person: "Sam Lee" }, grant)).person_page;
      expect(page.average_out_cents).toBe(Math.round((1234 * 3) / 4));
    }
  });

  it("says when no rows name that person", async () => {
    const { figures, search } = await setup();
    expect(JSON.stringify(await figures({ person: "Nobody" }))).toContain("No person");
    expect(ids(await search({ person: "Nobody" }))).toEqual([]);
  });
});
