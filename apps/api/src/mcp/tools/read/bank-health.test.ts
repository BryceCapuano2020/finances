import { expect, it } from "vitest";
import { makeAccount } from "../../../../test/builders.ts";
import { testD1 } from "../../../../test/d1.ts";
import { testContext } from "../../../../test/mcp.ts";
import { call } from "../../../../test/mcp-read.ts";
import { d1Ledger } from "../../../db/ledger.ts";
import type { PlaidPort } from "../../contract.ts";
import { listAccounts } from "./accounts.ts";
import { getOverview } from "./overview.ts";

// One bank's login lapsed in August. A later run for the other bank succeeded today.
const connection = (institution: string, error: string | null, lastChecked: string) => ({
  id: institution,
  institution,
  status: "live",
  history_ready: true,
  last_checked: lastChecked,
  error,
  newest_run_id: null,
});

const plaid = {
  connections: async () => ({
    ok: true as const,
    value: [
      connection("Old Bank", "ITEM_LOGIN_REQUIRED", "2026-08-04T12:00:00Z"),
      connection("Good Bank", null, "2026-09-10T11:00:00Z"),
    ],
  }),
} as unknown as PlaidPort;

const banks = async (accountIds: "all" | string[] = "all") => {
  const db = testD1();
  const now = "2026-09-10T12:00:00Z";
  const bank = (id: string, institution: string) =>
    makeAccount({ id, externalId: `ext-${id}`, source: "plaid", institution });
  await d1Ledger(db, () => now).upsertAccounts([
    bank("old", "Old Bank"),
    bank("good", "Good Bank"),
  ]);
  await db
    .prepare(
      "INSERT INTO sync_runs (source, started_at, finished_at, ok, counts_json) VALUES ('plaid', '2026-09-10T11:00:00Z', '2026-09-10T11:00:00Z', 1, '{}')",
    )
    .run();
  const { ctx } = testContext({ db, now: new Date(now), accountIds, plaid: () => plaid });
  const ask = async (tool: typeof getOverview | typeof listAccounts) => {
    const result = await call(tool, {}, ctx);
    // biome-ignore lint/suspicious/noExplicitAny: each tool returns its own shape
    return result.data as any;
  };
  return { ask };
};

it("says which bank needs reconnecting in the overview", async () => {
  const { ask } = await banks();
  expect((await ask(getOverview)).sync).toEqual([
    {
      source: "plaid",
      ok: false,
      last_ok_at: "2026-09-10T11:00:00Z",
      age_hours: 1,
      needs_reconnect: ["Old Bank"],
    },
  ]);
});

it("gives each account its own connection's check time and error", async () => {
  const { ask } = await banks();
  const rows = (await ask(listAccounts)).rows;
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "old",
        last_sync_at: "2026-08-04T12:00:00Z",
        needs_reconnect: true,
      }),
      expect.objectContaining({ id: "good", last_sync_at: "2026-09-10T11:00:00Z" }),
    ]),
  );
  expect(rows.find((r: { id: string }) => r.id === "good")).not.toHaveProperty("needs_reconnect");
});

it("names no bank outside a limited connection's accounts", async () => {
  const { ask } = await banks(["good"]);
  expect((await ask(getOverview)).sync[0]).toMatchObject({ ok: true });
  expect((await ask(getOverview)).sync[0]).not.toHaveProperty("needs_reconnect");
});
