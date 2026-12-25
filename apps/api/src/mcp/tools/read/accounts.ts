import {
  accountCheckAt,
  accountDisplayName,
  accountFilterOptions,
  accountRowIds,
  groupAccounts,
  isDebt,
  itemFor,
  needsSignIn,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
  staleAccounts,
} from "@finances/core";
import { bankChecks } from "./banks.ts";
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
  history_account_ids: s.opt(s.arr(s.str())),
  unlisted_on: s.opt(s.str()),
  last_sync_at: s.opt(s.nullable(s.str())),
  needs_reconnect: s.opt(s.bool()),
  stale: s.opt(s.bool()),
  subtype: s.opt(s.str()),
  mask: s.opt(s.nullable(s.str())),
  official_name: s.opt(s.nullable(s.str())),
  updated_at: s.opt(s.str()),
});

const filterEntry = s.obj({ id: s.str(), name: s.str(), account_ids: s.arr(s.str()) });

export const listAccounts = readTool({
  name: "list_accounts",
  title: "List accounts",
  description: `Accounts with type, balance, source, sync state, plus Transactions filter names (filter_entries) with ids. history_account_ids: pass to search_transactions account for what its page's All transactions link lists. include_hidden adds hidden and closed. ${THIRD_PARTY_TEXT}`,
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
    // The output has no way to say unknown, and 0 would be a lie.
    const all = (await ctx.ledger.accounts()).filter((a) => a.balanceMissing !== "never");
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
    const checks = await bankChecks(ctx);
    // A bank account's time is its own connection's, not the last run's across all banks.
    const lastSyncOf = (a: (typeof shown)[number]) => {
      if (a.bankLastReportedOn) return a.bankLastReportedOn;
      const connection = itemFor(a, checks);
      if (connection) return connection.lastSyncedAt;
      const run = syncs.get(a.source);
      return run?.ok ? run.finishedAt : null;
    };
    const stale = new Set(
      staleAccounts(
        shown,
        ctx.today,
        (a) => accountCheckAt(a, checks),
        (a) => needsSignIn(a, checks),
      ).map((a) => a.id),
    );
    const linked = await ctx.ledger.linkedAccounts();
    const pageOfRows = (id: string) => {
      const ids = accountRowIds({ accounts: linked, transactions: [] }, id);
      return ids.length > 1 ? { history_account_ids: ids } : {};
    };
    const rows = [...grouped.assets, ...grouped.debts].slice(offset).map((a) => ({
      ...pageOfRows(a.id),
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
      ...(a.bankLastReportedOn ? { unlisted_on: a.bankLastReportedOn } : {}),
      last_sync_at: lastSyncOf(a),
      ...(needsSignIn(a, checks) ? { needs_reconnect: true } : {}),
      ...(stale.has(a.id) ? { stale: true } : {}),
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
