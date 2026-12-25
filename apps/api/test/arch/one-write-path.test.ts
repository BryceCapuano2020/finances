import { describe, expect, it } from "vitest";
import { read, sourceFiles } from "./scan.ts";

const WRITE_MODULE = ["apps/api/src/db/write/", "apps/api/src/db/changes/"];

const INFRA_TABLES = new Set([
  "plaid_items",
  "plaid_item_accounts",
  "plaid_account_listings",
  "plaid_locks",
  "plaid_webhook_seen",
  "plaid_sync_runs",
  "plaid_raw_transactions",
  "plaid_raw_accounts",
  "plaid_link_steps",
  "plaid_held_accounts",
  "plaid_kept_removals",
  "oauth_tokens",
  "institution_logos",
  "prices",
  "sync_runs",
  "check_snapshots",
  "check_alerts",
  "mcp_connections",
  "mcp_auth_requests",
  "mcp_usage",
  "mcp_previews",
  "mcp_idempotency",
]);

const BURN_DOWN: Record<string, number> = {
  "apps/api/src/db/ledger-category-merge.ts": 12,
  "apps/api/src/db/ledger-edit-daily.ts": 15,
  "apps/api/src/db/ledger-edit.ts": 5,
  "apps/api/src/db/ledger-preferences.ts": 1,
  "apps/api/src/db/ledger-sync-state.ts": 2,
  "apps/api/src/db/ledger-write.ts": 21,
  "apps/api/src/sources/plaid/flows.ts": 1,
};

const MUTATION =
  /\b(?:INSERT\s+(?:OR\s+[A-Z]+\s+)?INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+[A-Z]+)?|DELETE\s+FROM)\s+([a-z_]+|\$\{)/g;

const ledgerWriteCount = (text: string) =>
  [...text.matchAll(MUTATION)].filter(([, table]) => !INFRA_TABLES.has(table ?? "")).length;

const templatedTables = (text: string) =>
  [...text.matchAll(MUTATION)].filter(([, table]) => table === "${").length;

const outsideWriteModule = () =>
  Object.fromEntries(
    sourceFiles("apps/api/src", "packages")
      .filter((f) => !WRITE_MODULE.some((dir) => f.startsWith(dir)))
      .map((f) => [f, ledgerWriteCount(read(f))] as const)
      .filter(([, n]) => n > 0),
  );

describe("one write path", () => {
  it("finds ledger writes and skips infra tables and upsert clauses", () => {
    expect(ledgerWriteCount("INSERT OR IGNORE INTO transaction_tags (a) VALUES (1)")).toBe(1);
    expect(ledgerWriteCount("UPDATE transactions SET x = 1")).toBe(1);
    expect(ledgerWriteCount(`UPDATE OR IGNORE ${"$"}{table} SET x = 1`)).toBe(1);
    expect(ledgerWriteCount(`DELETE FROM ${"$"}{table} WHERE id = ?`)).toBe(1);
    expect(
      ledgerWriteCount("INSERT INTO prices (a) VALUES (1) ON CONFLICT DO UPDATE SET a = 1"),
    ).toBe(0);
    expect(ledgerWriteCount("DELETE FROM plaid_locks WHERE name = ?")).toBe(0);
  });

  it("writes the ledger only through commands and the change log", () => {
    expect(
      outsideWriteModule(),
      "Ledger SQL outside apps/api/src/db/write. Write a command in packages/core/src/commands instead. If you removed writes from a listed file, lower or delete its BURN_DOWN entry.",
    ).toEqual(BURN_DOWN);
  });

  it("names every table it writes outside the write module, so each write counts once", () => {
    const templated = sourceFiles("apps/api/src", "packages")
      .filter((f) => !WRITE_MODULE.some((dir) => f.startsWith(dir)))
      .filter((f) => templatedTables(read(f)) > 0);
    expect(templated).toEqual([]);
  });
});
