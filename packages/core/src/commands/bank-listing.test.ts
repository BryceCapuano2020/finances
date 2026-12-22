import { describe, expect, it } from "vitest";
import type { ChangeRecord } from "../changes/types.ts";
import type { Account } from "../domain.ts";
import { netWorthView } from "../networth/view.ts";
import type { BankAccount } from "../sync/types.ts";
import { closeAccount } from "./close-account.ts";
import { keepByStatement } from "./keep-by-statement.ts";
import { syncAccounts } from "./sync-accounts.ts";

const NOW = "2030-12-10T08:00:00Z";

const bank = (id: string): BankAccount => ({
  id,
  external_id: id,
  name: id,
  official_name: null,
  institution: "Sample Bank",
  type: "cash",
  subtype: "",
  mask: null,
  balance_cents: 1_000,
});

const stored = (patch: ChangeRecord = {}): ChangeRecord => ({
  source: "plaid",
  closed_on: null,
  bank_last_reported_on: null,
  ...patch,
});

const sync = (reported: (ChangeRecord | null)[], missing: (ChangeRecord | null)[]) => {
  const input = {
    item_id: "item1",
    accounts: reported.map((_, i) => bank(`in${i}`)),
    unreported: missing.map((_, i) => ({ id: `out${i}`, last_reported_on: "2030-12-04" })),
  };
  const planned = syncAccounts.plan([...reported, ...missing], input, NOW);
  if (!planned.ok) throw new Error(planned.message);
  return planned.plan.ops.map((op) => [op.key.id, "values" in op ? op.values : null]);
};

describe("an account the bank stops listing", () => {
  it("is marked with the last day the bank reported it, and nothing else changes", () => {
    expect(sync([], [stored()])).toEqual([["out0", { bank_last_reported_on: "2030-12-04" }]]);
  });

  it("keeps the first day it was marked with", () => {
    expect(sync([], [stored({ bank_last_reported_on: "2030-11-01" })])).toEqual([]);
  });

  it.each([
    ["closed", stored({ closed_on: "2030-12-01" })],
    ["kept by statement", stored({ source: "manual" })],
    ["not in the ledger", null],
  ])("is left alone when %s", (_, row) => {
    expect(sync([], [row])).toEqual([]);
  });

  it("loses the mark when the bank reports it again", () => {
    const [[id, values]] = sync([stored({ bank_last_reported_on: "2030-11-01" })], []) as [
      [string, ChangeRecord],
    ];
    expect(id).toBe("in0");
    expect(values.bank_last_reported_on).toBeNull();
  });
});

describe("closing a marked account", () => {
  const close = (row: ChangeRecord | null) =>
    closeAccount.plan([row], { account: "a1", on: "2030-12-10" }, NOW);

  it("sets the day it closed", () => {
    expect(close(stored({ bank_last_reported_on: "2030-12-04" }))).toEqual({
      ok: true,
      plan: {
        ops: [
          {
            kind: "update",
            table: "accounts",
            key: { id: "a1" },
            values: { closed_on: "2030-12-10" },
          },
        ],
      },
    });
  });

  it("refuses an account the bank still lists, or one that is not there", () => {
    expect(close(stored())).toMatchObject({ ok: false, code: "invalid_input" });
    expect(close(null)).toMatchObject({ ok: false, code: "not_found" });
  });

  it("does nothing to a closed account", () => {
    expect(close(stored({ closed_on: "2030-12-01" }))).toEqual({ ok: true, plan: { ops: [] } });
  });
});

describe("net worth with an account the bank no longer lists", () => {
  const account = (id: string, balanceCents: number, patch: Partial<Account> = {}): Account => ({
    id,
    source: "plaid",
    externalId: id,
    name: id,
    institution: "Sample Bank",
    type: "cash",
    subtype: "",
    balanceCents,
    updatedAt: NOW,
    ...patch,
  });
  const point = (date: string, accountCents: Record<string, number>) => ({
    date,
    assetsCents: Object.values(accountCents).reduce((sum, c) => sum + c, 0),
    liabilitiesCents: 0,
    accountCents,
  });

  it("keeps its balance in the total and leaves it out of the change", () => {
    const view = netWorthView(
      [
        point("2030-11-01", { open: 500_000, gone: 800_000 }),
        point("2030-12-10", { open: 1_300_000, gone: 800_000 }),
      ],
      [account("open", 1_300_000), account("gone", 800_000, { bankLastReportedOn: "2030-12-01" })],
      "2030-12-10",
      "ALL",
    );
    expect(view.currentCents).toBe(2_100_000);
    expect(view.changeCents).toBe(800_000);
    expect(view.leftOut).toBe("Change leaves out 1 account last updated Dec 1");
  });
});

describe("keeping a marked account by statement", () => {
  it("drops the mark, since no sync can clear it after that", () => {
    const row = stored({ bank_last_reported_on: "2030-12-04" });
    const planned = keepByStatement.plan([row], { account: "a1", feed_ended: true }, NOW);
    expect(planned).toMatchObject({
      plan: { ops: [{ values: { source: "manual", bank_last_reported_on: null } }] },
    });
  });
});
