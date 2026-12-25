import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { account, LUMP, lumpWorld, NOW } from "../../../test/plaid/lump-world.ts";
import { plaidConfig } from "./client.ts";
import { linkDeps } from "./held-actions.ts";
import { plaidItems } from "./items.ts";
import { type Confirmation, startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { runPlaidSync } from "./source.ts";
import { tokenVault } from "./vault.ts";

type Bank = "item-1" | "item-2";

interface Preview {
  accounts: { plaidAccount: string; type: string; cents: number | null }[];
  wholes: { id: string }[];
}

const household = async (other: ReturnType<typeof account>[], later: boolean, mine: boolean[]) => {
  const w = await lumpWorld(mine[0] ? null : 2000);
  if (mine[1]) Object.assign(w.listed[1] as object, account("brokerage", null));
  let arrived = false;
  const arrive = async () => {
    if (!arrived) await w.otherBank(other);
    arrived = true;
  };
  if (!later) await arrive();
  const config = await plaidConfig(w.env, w.deps);
  if (!config) throw new Error("Plaid not configured");
  const at = linkDeps(w.env, w.deps, config);
  const press = async (bank: Bank, body: Confirmation, stalls: boolean) => {
    const item = await at.items.get(bank);
    if (stalls && item?.status === "preview")
      return (await startLink(at, item, body)).ok ? 202 : 409;
    return (await w.send(`/items/${bank}/confirm`, body)).status;
  };
  const advance = (bank: Bank) => driveLink(at, bank, 0);
  const answer = async (bank: Bank, all: boolean, take: boolean, stalls: boolean) => {
    const res = await w.send(`/items/${bank}/preview`);
    if (!res.ok) return null;
    const { accounts, wholes } = (await res.json()) as Preview;
    if (!accounts.length) return null;
    const parts = Object.fromEntries(
      take && wholes.length
        ? accounts.filter((a) => a.cents !== null).map((a) => [a.plaidAccount, LUMP])
        : [],
    );
    const body = {
      matches: Object.fromEntries(accounts.map((a) => [a.plaidAccount, null])),
      parts,
      ...(all && Object.keys(parts).length && { finished: [LUMP] }),
    };
    return { said: await press(bank, body, stalls), finished: "finished" in body };
  };
  const balances = async () => {
    Object.assign(w.listed[0] as object, account("roth", 2000));
    Object.assign(w.listed[1] as object, account("brokerage", 3000));
    for (const a of other) Object.assign(a, account(a.account_id, 1000));
    const items = plaidItems(w.db, await tokenVault(TOKEN_KEY));
    for (const bank of ["item-1", ...(arrived ? ["item-2"] : [])])
      await items.requestSync(bank, NOW.toISOString());
    await runPlaidSync(w.env, w.deps);
  };
  const uncounted = async () => {
    for (const bank of ["item-1", "item-2"] as const)
      for (let i = 0; i < 20; i++) await advance(bank);
    const here = new Set((await w.ledger.accounts()).map((a) => a.id));
    const theirs = arrived ? other : [];
    return [...w.listed, ...theirs].filter((a) => !here.has(`plaid:${a.account_id}`));
  };
  return { ...w, arrive, answer, advance, balances, uncounted };
};

const bank = fc.constantFrom<Bank>("item-1", "item-2");
const step = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ bank, all: fc.boolean(), take: fc.boolean(), stalls: fc.boolean() }),
  },
  { weight: 2, arbitrary: fc.record({ advance: bank }) },
  { weight: 1, arbitrary: fc.constant("balances" as const) },
  { weight: 1, arbitrary: fc.constant("arrive" as const) },
);

describe("That was all with two banks in any order", () => {
  it("never removes money while an investment account of a bank that has arrived is not counted", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 2 }),
        fc.boolean(),
        fc.tuple(fc.boolean(), fc.boolean()),
        fc.array(step, { minLength: 1, maxLength: 7 }),
        async (waits, later, mine, steps) => {
          const other = waits.map((none, i) => account(`other${i}`, none ? null : 1000));
          const home = await household(other, later, mine);
          for (const next of steps) {
            if (next === "arrive") await home.arrive();
            else if (next === "balances") await home.balances();
            else if ("advance" in next) await home.advance(next.advance);
            else {
              const before = await home.lump();
              const out = await home.answer(next.bank, next.all, next.take, next.stalls);
              if (out?.finished && out.said === 202 && !before?.closedOn) {
                const missing = await home.uncounted();
                if ((await home.lump())?.closedOn)
                  expect(missing.map((a) => a.account_id)).toEqual([]);
              }
            }
          }
        },
      ),
      { numRuns: 150 },
    );
  }, 120_000);
});
