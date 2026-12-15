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
  balance_cents: { kind: "cents" },
  available_cents: { kind: "cents", nullable: true, optional: true },
  credit_limit_cents: { kind: "cents", nullable: true, optional: true },
  persistent_account_id: { ...nullableText, optional: true },
};

export const syncAccountsArgs: Args = {
  item_id: { kind: "id" },
  accounts: { kind: "list", of: { kind: "object", fields: accountFields } },
};

const providerValues = ({ id: _, ...account }: BankAccount): ChangeRecord => ({
  source: "plaid",
  available_cents: null,
  credit_limit_cents: null,
  persistent_account_id: null,
  ...account,
});

const changed = (current: ChangeRecord, next: ChangeRecord) =>
  ACCOUNT_BANK_OWNED.some((f) => (current[f] ?? null) !== (next[f] ?? null));

export const syncAccounts: Command<SyncAccounts> = {
  name: "sync_accounts",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<SyncAccounts>(syncAccountsArgs, raw),
  reads: (input) => input.accounts.map((a) => ({ table: "accounts", key: { id: a.id } })),

  plan(rows, input, now) {
    const ops = input.accounts.flatMap((account, i): Op[] => {
      const current = rows[i];
      const values = { ...providerValues(account), updated_at: now };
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
    return { ok: true, plan: { ops } };
  },
};
