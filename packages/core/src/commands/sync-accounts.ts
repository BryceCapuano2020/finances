import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { ACCOUNT_BANK_OWNED } from "../sync/fields.ts";
import type { BankAccount, SyncAccounts } from "../sync/types.ts";
import type { Command, Op } from "./types.ts";

const nullableText = { kind: "text", nullable: true } as const;

const accountFields: Args = {
  id: { kind: "id" },
  external_id: { kind: "id" },
  name: { kind: "text" },
  official_name: nullableText,
  institution: { kind: "text" },
  type: { kind: "enum", values: ["cash", "credit", "investment", "loan", "other"] },
  subtype: { kind: "text" },
  mask: nullableText,
  balance_cents: { kind: "cents", nullable: true },
  available_cents: { kind: "cents", nullable: true, optional: true },
  credit_limit_cents: { kind: "cents", nullable: true, optional: true },
  persistent_account_id: { ...nullableText, optional: true },
};

export const syncAccountsArgs: Args = {
  item_id: { kind: "id" },
  accounts: { kind: "list", of: { kind: "object", fields: accountFields } },
  unreported: {
    kind: "list",
    of: { kind: "object", fields: { id: { kind: "id" }, last_reported_on: { kind: "date" } } },
    optional: true,
  },
};

// No balance keeps the last one, on its own day.
const balanceValues = (current: ChangeRecord | null, next: ChangeRecord): ChangeRecord => {
  if (next.balance_cents !== null) return { ...next, balance_missing: null };
  if (!current) return { ...next, balance_cents: 0, balance_missing: "never" };
  const { balance_cents, updated_at } = current;
  const balance_missing = current.balance_missing === "never" ? "never" : "stale";
  return { ...next, balance_cents, updated_at, balance_missing } as ChangeRecord;
};

const providerValues = ({ id: _, ...account }: BankAccount): ChangeRecord => ({
  source: "plaid",
  available_cents: null,
  credit_limit_cents: null,
  persistent_account_id: null,
  bank_last_reported_on: null,
  ...account,
});

const changed = (current: ChangeRecord, next: ChangeRecord) =>
  [...ACCOUNT_BANK_OWNED, "bank_last_reported_on", "balance_missing"].some(
    (f) => (current[f] ?? null) !== (next[f] ?? null),
  );

// The mark keeps the first day, and an account the owner has taken off the feed gets none.
const marks = (rows: (ChangeRecord | null)[], unreported: SyncAccounts["unreported"] = []) =>
  unreported.flatMap(({ id, last_reported_on }, i): Op[] => {
    const current = rows[i];
    if (current?.source !== "plaid" || current.closed_on || current.bank_last_reported_on)
      return [];
    const values = { bank_last_reported_on: last_reported_on };
    return [{ kind: "update", table: "accounts", key: { id }, values }];
  });

export const syncAccounts: Command<SyncAccounts> = {
  name: "sync_accounts",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<SyncAccounts>(syncAccountsArgs, raw),
  reads: (input) =>
    [...input.accounts, ...(input.unreported ?? [])].map((a) => ({
      table: "accounts",
      key: { id: a.id },
    })),

  plan(rows, input, now) {
    const ops = input.accounts.flatMap((account, i): Op[] => {
      const current = rows[i];
      const values = balanceValues(current ?? null, {
        ...providerValues(account),
        updated_at: now,
      });
      const key = { id: account.id };
      if (!current)
        return [
          {
            kind: "upsert",
            table: "accounts",
            key,
            values: { ...values, user_name: null, hidden: 0 },
          },
        ];
      return changed(current, values) ? [{ kind: "update", table: "accounts", key, values }] : [];
    });
    const marked = marks(rows.slice(input.accounts.length), input.unreported);
    return { ok: true, plan: { ops: [...ops, ...marked] } };
  },
};
