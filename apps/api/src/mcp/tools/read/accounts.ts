import {
  accountDisplayName,
  accountFilterOptions,
  groupAccounts,
  isDebt,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
} from "@finances/core";
import { historyFrom } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const row = s.obj({
  id: s.str(),
  name: s.str(),
  institution: s.str(),
  type: s.str(),
  group: s.oneOf(["assets", "debts"]),
  balance_cents: s.cents(),
  source: s.str(),
  has_bank_feed: s.bool(),
  hidden: s.bool(),
  closed: s.bool(),
  closed_on: s.opt(s.str()),
  last_sync_at: s.opt(s.nullable(s.str())),
  subtype: s.opt(s.str()),
  mask: s.opt(s.nullable(s.str())),
  official_name: s.opt(s.nullable(s.str())),
  updated_at: s.opt(s.str()),
});

const filterEntry = s.obj({ id: s.str(), name: s.str(), account_ids: s.arr(s.str()) });

export const listAccounts = readTool({
  name: "list_accounts",
  title: "List accounts",
  description: `Accounts with type, balance, source and sync state, plus filter_entries: the account names the Transactions filter lists, each with every account id behind it. Hidden and closed accounts appear only with include_hidden. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    include_hidden: s.opt(s.bool()),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    currency: s.str(),
    filter_entries: s.arr(filterEntry),
    ...pageOf(row),
  }),
  async run(input, ctx) {
    const all = await ctx.ledger.accounts();
    const shown = input.include_hidden ? all : all.filter((a) => !a.closedOn && !a.hidden);
    const grouped = groupAccounts(shown);
    const offset = readCursor(input.cursor, input.include_hidden ? "all" : "open");
    const limit = pageLimit(input.limit);
    const syncs = new Map(
      await Promise.all(
        [...new Set(shown.map((a) => a.source))].map(
          async (source) => [source, await ctx.ledger.lastSync(source)] as const,
        ),
      ),
    );
    const rows = [...grouped.assets, ...grouped.debts].slice(offset).map((a) => ({
      id: a.id,
      name: accountDisplayName(a),
      institution: a.institution,
      type: a.type,
      group: isDebt(a) ? ("debts" as const) : ("assets" as const),
      balance_cents: a.balanceCents,
      source: a.source,
      has_bank_feed: a.source === "plaid",
      hidden: a.hidden === true,
      closed: Boolean(a.closedOn),
      ...(a.closedOn ? { closed_on: a.closedOn } : {}),
      last_sync_at: syncs.get(a.source)?.ok ? (syncs.get(a.source)?.finishedAt ?? null) : null,
      ...(input.response_format === "detailed"
        ? {
            subtype: a.subtype,
            mask: a.mask ?? null,
            official_name: a.officialName ?? null,
            updated_at: a.updatedAt,
          }
        : {}),
    }));
    const withRows = await ctx.ledger.accountIdsWithRows(historyFrom(ctx), ctx.today);
    const filterEntries = accountFilterOptions({
      accounts: all.filter((a) => ctx.allows(a.id)),
      transactions: withRows.filter(ctx.allows).map((accountId) => ({ accountId })),
    });
    return {
      currency: CURRENCY,
      filter_entries: filterEntries.map((o) => ({
        id: o.id,
        name: o.name,
        account_ids: o.accountIds,
      })),
      ...paginate(rows.slice(0, limit + 1), {
        limit,
        offset,
        query: input.include_hidden ? "all" : "open",
      }),
    };
  },
});
