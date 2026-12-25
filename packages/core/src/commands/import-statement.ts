import { type Args, validateArgs } from "../objects/args.ts";
import { owedStatement, tieOut } from "../statements/tie-out.ts";
import type { Statement } from "../statements/types.ts";
import { pairRows } from "../sync/pair-rows.ts";
import { BANK_ID_PREFIX, type MatchableRow } from "../sync/types.ts";
import { looselySame } from "../sync/words.ts";
import { type Command, type Op, refused } from "./types.ts";

export const MAX_STATEMENT_ROWS = 1_000;
const FED_BY_HAND = ["manual", "monarch"];
// A bank feed dates a charge by purchase, a statement by posting.
const FEED_DAYS = 4;

interface StatementRow {
  date: string;
  amount_cents: number;
  description: string;
}

export interface LedgerRow extends StatementRow {
  id: string;
}

interface StatementImport {
  account: string;
  start: string;
  end: string;
  opening_cents: number;
  closing_cents: number;
  owed?: boolean;
  rows: StatementRow[];
  import_id: string;
  existing: LedgerRow[];
  removed: StatementRow[];
  newest_statement_end: string | null;
  typed_balance_date: string | null;
}

const row: Args = {
  date: { kind: "date" },
  amount_cents: { kind: "cents" },
  description: { kind: "text", maxLength: 500 },
};

export const importStatementArgs: Args = {
  account: { kind: "ref", relation: "account" },
  start: { kind: "date" },
  end: { kind: "date" },
  opening_cents: { kind: "cents" },
  closing_cents: { kind: "cents" },
  owed: { kind: "boolean", optional: true },
  rows: { kind: "list", of: { kind: "object", fields: row }, maxItems: MAX_STATEMENT_ROWS },
};

const fields: Args = {
  ...importStatementArgs,
  import_id: { kind: "id" },
  existing: { kind: "list", of: { kind: "object", fields: { id: { kind: "id" }, ...row } } },
  removed: { kind: "list", of: { kind: "object", fields: row } },
  newest_statement_end: { kind: "date", nullable: true },
  typed_balance_date: { kind: "date", nullable: true },
};

const matchable = (id: string, r: StatementRow): MatchableRow => ({
  id,
  date: r.date,
  amount_cents: r.amount_cents,
  merchant: r.description,
  raw_description: r.description,
  pending: false,
});

const sameEntry = (a: StatementRow, b: StatementRow) =>
  a.date === b.date && a.amount_cents === b.amount_cents;

// Each held row answers for one line only, so two equal charges stay two.
const claim = (
  lines: StatementRow[],
  held: StatementRow[],
  alike: (a: string, b: string) => boolean,
) => {
  const taken: StatementRow[] = [];
  const left = lines.filter((r) => {
    const i = held.findIndex((e) => sameEntry(e, r) && alike(e.description, r.description));
    if (i < 0) return true;
    held.splice(i, 1);
    taken.push(r);
    return false;
  });
  return { left, taken };
};

const exact = (a: string, b: string) => a === b;

/** The statement lines the ledger does not hold and nobody removed. */
export const freshRows = (
  rows: StatementRow[],
  existing: LedgerRow[],
  removed: StatementRow[] = [],
) => {
  const unused = [...existing];
  const open = claim(rows, unused, exact).left;
  // Lines a removed row matches exactly pick last, so a looser line cannot take another's row.
  const { left: others, taken: was } = claim(open, [...removed], exact);
  const left = claim([...others, ...was], unused, looselySame).left;
  const fed = unused.filter((e) => e.id.startsWith(BANK_ID_PREFIX));
  const { pairs } = pairRows(
    left.map((r, i) => matchable(String(i), r)),
    fed.map((e) => matchable(e.id, e)),
    FEED_DAYS,
  );
  const held = new Set(pairs.map((p) => p.left.id));
  // Removed rows answer last: one merged into a bank row must not hold a second line.
  const gone = [...removed];
  const unexplained = left.filter((_, i) => !held.has(String(i)));
  return claim(claim(unexplained, gone, exact).left, gone, looselySame).left;
};

// Every sync writes a balance row dated today, so only other statements say how new this one is.
const setsBalance = ({ end, newest_statement_end, typed_balance_date }: StatementImport) =>
  (!newest_statement_end || end > newest_statement_end) &&
  (!typed_balance_date || typed_balance_date <= end);

const statementOf = (input: StatementImport): Statement => {
  const statement = {
    accountId: input.account,
    start: input.start,
    end: input.end,
    openingCents: input.opening_cents,
    closingCents: input.closing_cents,
    transactions: input.rows.map((r) => ({
      date: r.date,
      amountCents: r.amount_cents,
      description: r.description,
    })),
  };
  return input.owed ? owedStatement(statement) : statement;
};

export const importStatement: Command<StatementImport> = {
  name: "import_statement",
  object: "statement",
  destructive: false,
  parse: (raw) => validateArgs<StatementImport>(fields, raw),
  reads: ({ account, import_id, end }) => [
    { table: "accounts", key: { id: account } },
    { table: "statement_imports", key: { id: import_id } },
    { table: "account_balances", key: { account_id: account, date: end } },
  ],
  accounts: (_, { account }) => [account],

  plan([account, prior], input, now) {
    if (!account) return refused("not_found", "account not found");
    if (!FED_BY_HAND.includes(String(account.source)))
      return refused("import_has_feed", "this account syncs from a bank feed");
    if (account.opened_on)
      return refused("invalid_input", "this account is kept by hand, not by statement");
    if (prior) return refused("invalid_input", "this import already ran");
    if (input.start > input.end) return refused("invalid_input", "start is after end");
    const outside = input.rows.filter((r) => r.date < input.start || r.date > input.end);
    if (outside.length)
      return refused("invalid_input", `${outside.length} rows fall outside start and end`);
    const statement = statementOf(input);
    const tie = tieOut(statement);
    if (!tie.ties)
      return refused("import_unbalanced", "opening plus rows does not equal closing", {
        difference_cents: tie.differenceCents,
        hints: tie.hints.map((h) => ({ kind: h.kind, description: h.description })),
      });
    const fresh = freshRows(input.rows, input.existing, input.removed);
    const newest = setsBalance(input);
    if (!fresh.length && !newest) return { ok: true, plan: { ops: [] } };
    const ids = fresh.map((_, i) => `${input.import_id}:${i}`);
    const inserts = fresh.map(
      (r, i): Op => ({
        kind: "upsert",
        table: "transactions",
        key: { id: ids[i] as string },
        values: {
          account_id: input.account,
          date: r.date,
          amount_cents: r.amount_cents,
          merchant: r.description,
          raw_description: r.description,
          category_id: null,
          notes: "",
          pending: 0,
          reviewed: 0,
        },
      }),
    );
    const balance: Op = {
      kind: "upsert",
      table: "account_balances",
      key: { account_id: input.account, date: input.end },
      values: { balance_cents: statement.closingCents },
    };
    const record: Op = {
      kind: "upsert",
      table: "statement_imports",
      key: { id: input.import_id },
      values: {
        account_id: input.account,
        start_date: input.start,
        end_date: input.end,
        opening_cents: statement.openingCents,
        closing_cents: statement.closingCents,
        created_at: now,
      },
    };
    const current: Op[] = newest
      ? [
          {
            kind: "update",
            table: "accounts",
            key: { id: input.account },
            values: { balance_cents: statement.closingCents },
          },
        ]
      : [];
    return { ok: true, plan: { ops: [...inserts, balance, ...current, record] } };
  },
};
