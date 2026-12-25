import { currentNetWorth } from "@finances/core";
import {
  confirmBody,
  type LinkPreview,
  replacementView,
  startOfReview,
  tickNone,
  tickPart,
} from "@finances/views/connections/review";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { assistant } from "../../../test/mcp/bank.ts";
import { TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { account, LUMP, lumpWorld, NOW } from "../../../test/plaid/lump-world.ts";
import { plaidItems } from "./items.ts";
import { runPlaidSync } from "./source.ts";
import { tokenVault } from "./vault.ts";

const DAY = "2030-11-10";
const EDGES = [
  899_999, 900_000, 949_999, 950_000, 970_000, 999_999, 1_000_000, 1_000_001, 1_030_000, 1_050_000,
  1_050_001, 1_100_000, 1_100_001,
];
const cents = fc.oneof(fc.constantFrom(...EDGES), fc.integer({ min: 1, max: 2_500_000 }));
const listing = (id: string, amount: number | null) =>
  account(id, amount === null ? null : amount / 100);

const scenario = fc.record({
  balances: fc.tuple(cents, cents, cents),
  count: fc.integer({ min: 1, max: 3 }),
  ticked: fc.tuple(fc.boolean(), fc.boolean(), fc.boolean()),
  thatWasAll: fc.boolean(),
  oldImport: fc.boolean(),
  later: fc.boolean(),
  oneWaits: fc.boolean(),
  assisted: fc.boolean(),
});

type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never;

const IDS = ["roth", "rollover", "annuity"];

const world = async ({ balances, count, oldImport, later, oneWaits }: Scenario) => {
  const w = await lumpWorld(null);
  await w.ledger.recordBalances([
    { accountId: LUMP, date: oldImport ? "2030-10-01" : "2030-11-09", balanceCents: 1_000_000 },
  ]);
  const sync = async () => {
    await plaidItems(w.db, await tokenVault(TOKEN_KEY)).requestSync("item-1", NOW.toISOString());
    expect((await runPlaidSync(w.env, w.deps))?.error).toBeUndefined();
  };
  const amounts = IDS.slice(0, count).map((id, i) => [id, balances[i] as number] as const);
  const waiting = oneWaits ? [listing("escrow", null)] : [];
  if (later) {
    w.listed.splice(0, 2, listing("brokerage", 100), ...amounts.map(([id]) => listing(id, null)));
    expect((await w.confirm({ matches: { "plaid:brokerage": null } })).status).toBe(202);
    w.listed.splice(1, count, ...amounts.map(([id, amount]) => listing(id, amount)));
    w.listed.push(...waiting);
    await sync();
  } else w.listed.splice(0, 2, ...amounts.map(([id, amount]) => listing(id, amount)), ...waiting);
  return w;
};

const chosen = (preview: LinkPreview, { ticked, thatWasAll }: Scenario) => {
  let { picks, replaced } = startOfReview(preview, DAY);
  const sent = preview.accounts.filter((a) => a.cents != null);
  for (const [i, a] of sent.entries()) {
    if (Boolean(replaced.parts[a.plaidAccount]) === ticked[i]) continue;
    ({ picks, replaced } = tickPart(picks, replaced, a.plaidAccount, LUMP));
  }
  if (!Object.keys(replaced.parts).length) replaced = tickNone(replaced, LUMP);
  replaced = { ...replaced, chosenAll: new Set(thatWasAll ? [LUMP] : []) };
  return { picks, view: replacementView(preview, picks, replaced, DAY) };
};

describe("what the screen showed, confirmed with nothing changed", () => {
  it("goes through, and net worth does what it named", async () => {
    await fc.assert(
      fc.asyncProperty(scenario, async (s) => {
        const w = await world(s);
        const preview = (await (await w.send("/items/item-1/preview")).json()) as LinkPreview;
        const { picks, view } = chosen(preview, s);
        const body = confirmBody(picks, new Set(), view.replaced);
        const worth = async () => currentNetWorth(await w.ledger.accounts());
        const before = await worth();
        expect(view.netWorth?.now).toBe(before);
        if (s.assisted) {
          const call = assistant(w.db, w.env, w.deps, NOW);
          const { likelyAccepted: _, ...choices } = body;
          const args = { connection: "item-1", action: "confirm", ...choices };
          const dry = await call("decide_bank_matches", { ...args, dry_run: true });
          expect(JSON.stringify(dry.value)).toContain(`difference ${view.netWorth?.difference},`);
          expect(await call("decide_bank_matches", args)).toMatchObject({ ok: true });
        } else expect((await w.confirm(body)).status).toBe(202);
        expect((await worth()) - before).toBe(view.netWorth?.difference);
      }),
      { numRuns: 150 },
    );
  }, 240_000);
});
