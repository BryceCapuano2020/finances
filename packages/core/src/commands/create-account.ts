import { tooLarge } from "../money.ts";
import { MAX_ACCOUNT_NAME } from "../objects/account.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, refused } from "./types.ts";

const HAND_ACCOUNT_TYPES = ["cash", "credit", "loan", "investment", "other"] as const;

export interface CreateAccount {
  id: string;
  name: string;
  type: (typeof HAND_ACCOUNT_TYPES)[number];
  balance_cents: number;
  today: string;
}

export const createAccountArgs: Args = {
  name: { kind: "text", maxLength: MAX_ACCOUNT_NAME },
  type: { kind: "enum", values: [...HAND_ACCOUNT_TYPES] },
  balance_cents: { kind: "cents" },
};

const filledIn: Args = { id: { kind: "id" }, today: { kind: "date" } };

const OWED = new Set(["credit", "loan"]);

export const createAccount: Command<CreateAccount> = {
  name: "create_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<CreateAccount>({ ...createAccountArgs, ...filledIn }, raw),
  reads: ({ id }) => [{ table: "accounts", key: { id } }],
  plan([current], { id, name, type, balance_cents, today }, now) {
    if (current) return refused("invalid_input", "that account exists");
    if (!name.trim()) return refused("invalid_input", "name is required");
    if (tooLarge(balance_cents)) return refused("invalid_input", "that amount is too large");
    const values = {
      source: "manual",
      external_id: id,
      name: name.trim(),
      institution: "Manual",
      type,
      subtype: type,
      balance_cents: OWED.has(type) ? -Math.abs(balance_cents) : balance_cents,
      updated_at: now,
      opened_on: today,
      hidden: 0,
    };
    return {
      ok: true,
      plan: { ops: [{ kind: "upsert", table: "accounts", key: { id }, values }] },
    };
  },
};
