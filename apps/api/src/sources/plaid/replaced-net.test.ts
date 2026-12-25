import { currentNetWorth, investmentPerformance, linkWorth, seenOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { investmentInput } from "../../db/investment-input.ts";
import { replacing } from "../../mcp/tools/plaid/replaced.ts";
import "../../../test/cloudflare-workers.ts";
import { makeAccount } from "../../../test/builders.ts";
import { LUMP, NEW, NOW, lumpWorld as setup } from "../../../test/plaid/lump-world.ts";

interface Preview {
  netWorthCents: number;
  earlierCents: Record<string, number | null>;
  accounts: { plaidAccount: string; cents: number | null }[];
  wholes: { id: string; cents: number; asOf: string | null }[];
}

type Body = {
  matches: Record<string, string | null>;
  parts?: Record<string, string>;
  finished?: string[];
};

const IRA = "monarch:ira";

const world = async (ira: { hidden?: boolean; closed?: boolean } | null = null) => {
  const w = await setup();
  await w.ledger.recordBalances(
    ["2030-10-01", "2030-10-30"].map((date) => ({
      accountId: LUMP,
      date,
      balanceCents: 1_000_000,
    })),
  );
  if (ira) {
    await w.ledger.upsertAccounts([
      makeAccount({
        id: IRA,
        externalId: "ira",
        type: "investment",
        balanceCents: 200_000,
        ...(ira.closed && {
          source: "plaid" as const,
          institution: "Test Bank",
          name: "roth",
        }),
      }),
    ]);
    if (ira.closed)
      await w.db
        .prepare("UPDATE accounts SET closed_on = '2030-10-30' WHERE id = ?")
        .bind(IRA)
        .run();
    if (ira.hidden)
      await w.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = ?").bind(IRA).run();
  }
  const preview = async () => (await (await w.send("/items/item-1/preview")).json()) as Preview;
  const worth = async () => currentNetWorth(await w.ledger.accounts());
  const seen = async (body: Body) => seenOf(linkWorth(await preview(), body));
  const moved = async (body: Body) => {
    const said = await seen(body);
    const difference = said.after - said.now;
    expect(replacing((await preview()) as never, body).note).toBe(
      `. Net worth in cents now ${said.now}, after ${said.after}, difference ${difference}, left ${said.left}`,
    );
    expect(said.now).toBe(await worth());
    const res = await w.confirm({ ...body, seen: said });
    expect([res.status, await res.clone().text()]).toEqual([202, expect.any(String)]);
    return { said: difference, did: (await worth()) - said.now };
  };
  return { ...w, preview, seen, moved, worth };
};

describe("the difference named before a confirm", () => {
  it("comes with the last day of the import's balances", async () => {
    const w = await world();
    expect((await w.preview()).wholes).toMatchObject([{ id: LUMP, asOf: "2030-10-30" }]);
    expect(NOW.toISOString() > "2030-10-30").toBe(true);
  });

  it.each([
    ["a match", { matches: { ...NEW, "plaid:roth": LUMP } }, null, -100_000],
    ["a match far from close", { matches: { ...NEW, "plaid:brokerage": LUMP } }, null, -100_000],
    [
      "a match and a part",
      {
        matches: { ...NEW, "plaid:roth": IRA },
        parts: { "plaid:brokerage": LUMP },
        finished: [LUMP],
      },
      {},
      -300_000,
    ],
    [
      "a match to a hidden account",
      { matches: { ...NEW, "plaid:roth": IRA } },
      { hidden: true },
      300_000,
    ],
    [
      "a match to an account removed before",
      { matches: { ...NEW, "plaid:roth": IRA } },
      { closed: true },
      900_000,
    ],
  ])("is what net worth moves by for %s", async (_, body, ira, cents) => {
    const w = await world(ira);
    const { said, did } = await w.moved(body);
    expect(did).toBe(cents);
    expect(said).toBe(cents);
  });
});

describe("a balance that changes between the preview and Confirm", () => {
  it.each([
    ["a part", { matches: NEW, parts: { "plaid:roth": LUMP } }],
    ["a match", { matches: { ...NEW, "plaid:roth": LUMP } }],
  ])("is refused with a fresh preview for %s, then goes through", async (_, body) => {
    const w = await world();
    const seen = await w.seen(body);
    const roth = w.listed[0];
    if (roth) roth.balances.current = 7000;
    const refused = await w.confirm({ ...body, seen });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ stale: true });
    expect(await w.worth()).toBe(seen.now);
    const { said, did } = await w.moved(body);
    expect(did).toBe(said);
  });
});

describe("undoing a link that replaced the imported account", () => {
  const read = async (w: Awaited<ReturnType<typeof world>>) => {
    const points = await w.ledger.netWorth("2030-10-01", "2030-11-10", { backfill: false });
    const input = await investmentInput(w.ledger, "2030-10-01", "2030-11-10");
    const { series, startValueCents } = investmentPerformance(input, "2030-10-01", "2030-11-10");
    return { points, series, startValueCents, worth: await w.worth() };
  };

  it.each([
    ["by parts", { matches: NEW, parts: { "plaid:roth": LUMP }, finished: [LUMP] }],
    ["by a match", { matches: { ...NEW, "plaid:roth": LUMP } }],
  ])("brings it back with the same chart and start, %s", async (_, body) => {
    const w = await world();
    const before = await read(w);
    await w.moved(body);
    expect((await w.send("/runs/link:item-1/undo", {})).status).toBe(200);
    expect(await read(w)).toEqual(before);
  });
});
