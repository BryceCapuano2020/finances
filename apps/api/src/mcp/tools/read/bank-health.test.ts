import { expect, it } from "vitest";
import { household } from "../../../../test/household.ts";
import type { PlaidPort } from "../../contract.ts";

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
  const home = await household(
    "2026-09-10",
    {
      accounts: [
        { id: "old", source: "plaid", institution: "Old Bank" },
        { id: "good", source: "plaid", institution: "Good Bank" },
      ],
    },
    accountIds,
    plaid,
  );
  await home.db
    .prepare(
      "INSERT INTO sync_runs (source, started_at, finished_at, ok, counts_json) VALUES ('plaid', '2026-09-10T11:00:00Z', '2026-09-10T11:00:00Z', 1, '{}')",
    )
    .run();
  return home;
};

it("says which bank needs reconnecting in the overview", async () => {
  const { ask } = await banks();
  expect((await ask("get_overview")).sync).toEqual([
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
  const rows = (await ask("list_accounts")).rows;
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
  expect((await ask("get_overview")).sync[0]).toMatchObject({ ok: true });
  expect((await ask("get_overview")).sync[0]).not.toHaveProperty("needs_reconnect");
});
