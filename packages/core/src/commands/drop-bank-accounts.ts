import { type Args, validateArgs } from "../objects/args.ts";
import { LINKS_TABLE } from "../sync/types.ts";
import type { Command, RowRef } from "./types.ts";

interface DropBankAccounts {
  accounts: string[];
  balances: { account_id: string; date: string }[];
  holdings: { account_id: string; symbol: string }[];
  flows: string[];
}

const ids = { kind: "list", of: { kind: "id" } } as const;

export const dropBankAccountsArgs: Args = {
  accounts: ids,
  balances: {
    kind: "list",
    of: { kind: "object", fields: { account_id: { kind: "id" }, date: { kind: "date" } } },
  },
  holdings: {
    kind: "list",
    of: { kind: "object", fields: { account_id: { kind: "id" }, symbol: { kind: "text" } } },
  },
  flows: ids,
};

const rowsOf = ({ accounts, balances, holdings, flows }: DropBankAccounts): RowRef[] => [
  ...balances.map((b) => ({ table: "account_balances", key: { ...b } })),
  ...holdings.map((h) => ({ table: "holdings", key: { ...h } })),
  ...flows.map((plaid_id) => ({ table: "investment_flows", key: { plaid_id } })),
  ...accounts.map((plaid_account_id) => ({ table: LINKS_TABLE, key: { plaid_account_id } })),
  ...accounts.map((id) => ({ table: "accounts", key: { id } })),
];

export const dropBankAccounts: Command<DropBankAccounts> = {
  name: "drop_bank_accounts",
  object: "account",
  destructive: true,
  parse: (raw) => validateArgs<DropBankAccounts>(dropBankAccountsArgs, raw),
  reads: rowsOf,
  accounts: (_, input) => input.accounts,

  plan(rows, input) {
    const ops = rowsOf(input).flatMap((ref, i) =>
      rows[i] ? [{ kind: "delete" as const, ...ref }] : [],
    );
    return { ok: true, plan: { ops } };
  },
};
