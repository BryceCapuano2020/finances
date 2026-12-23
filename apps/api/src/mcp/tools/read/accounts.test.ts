import { accountDisplayName, demoAccounts, groupAccounts } from "@finances/core";
import { expect, it, vi } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call, fakeLedger, readContext } from "../../../../test/mcp-read.ts";
import { listAccounts } from "./accounts.ts";

const rows = (data: Record<string, unknown>) =>
  data.rows as {
    id: string;
    name: string;
    group: string;
    balance_cents: number;
    closed: boolean;
    closed_on?: string;
  }[];

it("lists open accounts grouped as the Accounts screen does", async () => {
  const { data } = await call(listAccounts, {});
  const open = demoAccounts().filter((a) => !a.closedOn && !a.hidden);
  const grouped = groupAccounts(open);
  expect(rows(data).map((r) => r.id)).toEqual(
    [...grouped.assets, ...grouped.debts].map((a) => a.id),
  );
  expect(rows(data)[0]).toMatchObject({
    name: accountDisplayName(grouped.assets[0] ?? (demoAccounts()[0] as never)),
    group: "assets",
    has_bank_feed: true,
    hidden: false,
  });
  expect(data.next_cursor).toBeNull();
  expect(validateOutput(listAccounts, data)).toBeNull();
});

it("shows closed accounts only when asked", async () => {
  const { data } = await call(listAccounts, { include_hidden: true });
  expect(rows(data).some((r) => r.closed_on === "2026-01-01")).toBe(true);
  for (const r of rows(data)) expect(r.closed).toBe(r.closed_on !== undefined);
  const open = await call(listAccounts, {});
  expect(rows(open.data).every((r) => r.closed === false)).toBe(true);
  expect(validateOutput(listAccounts, data)).toBeNull();
});

it("pages at the limit", async () => {
  const first = await call(listAccounts, { limit: 3 });
  expect(rows(first.data)).toHaveLength(3);
  const second = await call(listAccounts, { limit: 3, cursor: first.data.next_cursor });
  expect(rows(second.data)[0]?.id).not.toBe(rows(first.data)[0]?.id);
  expect(rows(second.data).length).toBeGreaterThan(0);
});

it("adds raw fields when detailed", async () => {
  const { data } = await call(listAccounts, { response_format: "detailed", limit: 1 });
  expect(rows(data)[0]).toHaveProperty("subtype");
  expect(validateOutput(listAccounts, data)).toBeNull();
});

it("finds filter entries without loading the transaction snapshot", async () => {
  const ledger = fakeLedger();
  const snapshot = vi.spyOn(ledger, "snapshot");
  const { data } = await call(listAccounts, {}, readContext({}, { ledger }));
  expect(snapshot).not.toHaveBeenCalled();
  expect((data.filter_entries as unknown[]).length).toBeGreaterThan(0);
});
