import { addDays, netWorthView } from "@finances/core";
import { d1Ledger } from "../../src/db/ledger.ts";
import { makeAccount } from "../builders.ts";
import { testD1 } from "../d1.ts";

const START = "2030-09-01";
const DAY_ONE = "2030-11-01";

const imported = (id: string, balanceCents: number) =>
  makeAccount({
    id: `monarch:${id}`,
    source: "monarch",
    externalId: id,
    type: "investment",
    name: id,
    balanceCents,
  });

export const bank = (id: string, balanceCents: number) =>
  makeAccount({
    id: `plaid:${id}`,
    source: "plaid",
    externalId: id,
    type: "investment",
    name: id,
    balanceCents,
  });

export const world = async () => {
  const db = testD1();
  let today = DAY_ONE;
  const ledger = d1Ledger(db, () => `${today}T12:00:00Z`);
  const lump = imported("lump", 1_000_000);
  await ledger.upsertAccounts([lump, imported("ira-one", 300_000), imported("ira-two", 200_000)]);
  for (let date = START; date < DAY_ONE; date = addDays(date, 1))
    await ledger.recordBalances(
      [lump, imported("ira-one", 300_000), imported("ira-two", 200_000)].map((a) => ({
        accountId: a.id,
        date,
        balanceCents: a.balanceCents,
      })),
    );
  const link = async (day: string, accounts: ReturnType<typeof bank>[]) => {
    today = day;
    await ledger.upsertAccounts(accounts);
    await ledger.recordBalances(
      accounts.map((a) => ({ accountId: a.id, date: day, balanceCents: a.balanceCents })),
    );
    for (const a of accounts)
      await db
        .prepare(
          "INSERT INTO plaid_account_links (plaid_account_id, item_id, confirmed_at) VALUES (?, ?, ?)",
        )
        .bind(a.id, `item-${a.externalId}`, `${day}T12:00:00Z`)
        .run();
  };
  const replace = (parts: string[], closes: boolean) =>
    ledger.replaceAccount({
      account: lump.id,
      parts: parts.map((id) => `plaid:${id}`),
      closes,
      on: today,
    });
  const view = async () => {
    const points = await ledger.netWorth("2000-01-01", today, { backfill: true, perAccount: true });
    return netWorthView(points, await ledger.linkedAccounts(), today, "ALL", { whole: false });
  };
  const rest = async () => (await ledger.accounts()).find((a) => a.id === lump.id)?.balanceCents;
  return { db, ledger, link, replace, view, rest };
};
