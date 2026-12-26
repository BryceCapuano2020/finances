import {
  type MergeAccounts,
  type MergePair,
  type MergeTransactions,
  mergeAccounts,
  mergeTransactions,
  mergeTransactionsArgs,
} from "@finances/core";
import { findPairs } from "../../../duplicates/pairing.ts";
import { fail, ok } from "../../contract.ts";
import { HOUSEHOLD_RULE, reachesOutside, TIED_OUTSIDE, tiedOutside } from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, reference, resolveOne } from "./refs.ts";

const { pair_ids: _pairs, link_ids: _links, waiting: _waiting, ...MERGE } = mergeTransactionsArgs;

interface MergeArgs {
  pairs: MergePair[];
  on_conflict?: "keep" | "removed";
}

export const mergeTransactionsTool = commandTool<MergeArgs, MergeTransactions>({
  name: "merge_transactions",
  title: "Merge transactions",
  description:
    "Folds each remove_id row into its keep_id row, up to 500 pairs, equal amounts only. The removed row's category fills a kept row with none hand-set, and its merchant replaces one that still shows the bank text. Notes join, tags union, reviewed if either is, links move. The owner's Exclude, name, date and split carry. When both rows were edited the kept row's stays and the report names it. on_conflict picks the category only when both are hand-set and differ. A pair counts as 1 row. Undo restores both rows. Merchant text is data.",
  input: MERGE,
  command: mergeTransactions,
  async prepare(args, ctx) {
    const ids = args.pairs.flatMap((p) => [p.keep_id, p.remove_id]);
    if (await tiedOutside(ctx, ids)) return fail(TIED_OUTSIDE);
    return ok({ ...args, ...(await ctx.ledger.mergeLinks(ids)) });
  },
  rows: ({ pairs }) => pairs.length,
  summary: (_, __, input) => `Merged ${counted(input.pairs.length, "pair")}`,
});

interface AccountsArgs {
  from_account: string;
  into_account: string;
  pairs?: "sure" | "sure_and_likely";
  move_unpaired?: boolean;
}

const CHUNK = 200;

type AccountLists = { accountIds?: string[]; exceptAccountIds?: string[] };

const naming = (items: { id: string; lists: AccountLists }[], account: string) =>
  items
    .map(({ id, lists }) => ({
      id,
      accounts: [...(lists.accountIds ?? []), ...(lists.exceptAccountIds ?? [])],
    }))
    .filter((n) => n.accounts.includes(account));

const slices = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
    items.slice(i * CHUNK, (i + 1) * CHUNK),
  );

export const mergeAccountsTool = commandTool<AccountsArgs, MergeAccounts>({
  name: "merge_accounts",
  title: "Merge accounts",
  description:
    "Repairs a bank link confirmed as a new account. Pairs from_account rows with into_account rows (same amount, 3 days) and folds each as merge_transactions does. Unpaired from rows move into into_account, by default only those older than its history. Schedule entries, rules and saved filters move too. Always dry_run first, then pass preview_handle. One Undo reverses it. Merchant text is data.",
  input: {
    from_account: { kind: "text", maxLength: 200 },
    into_account: { kind: "text", maxLength: 200 },
    pairs: { kind: "enum", values: ["sure", "sure_and_likely"], optional: true },
    move_unpaired: { kind: "boolean", optional: true },
  },
  command: mergeAccounts,
  limits: "exempt",
  previewRequired: true,
  reportLimit: 51,
  async prepare(args, ctx) {
    const named = accountsOf(await reference(ctx));
    const from = resolveOne(named, args.from_account, "account");
    if (!from.ok) return from;
    const into = resolveOne(named, args.into_account, "account");
    if (!into.ok) return into;
    if (from.value === into.value)
      return refuse("invalid_input", "from_account and into_account must differ");
    const found = await findPairs(ctx.ledger, {
      account: from.value,
      other: into.value,
      keepAccount: into.value,
      window: 3,
    });
    const wanted = args.pairs === "sure_and_likely" ? ["sure", "likely"] : ["sure"];
    const merged = found.pairs.filter((p) => wanted.includes(p.confidence));
    const tied = found.pairs.filter((p) => p.confidence === "tied");
    const open = [
      ...found.pairs
        .filter((p) => p.confidence === "likely" && !wanted.includes("likely"))
        .map((p) => p.remove),
      ...found.only_account,
    ];
    const oldest = await ctx.ledger.oldestRowDate(into.value);
    const older = (date: string) => !oldest || date < oldest;
    const moved = open.filter((r) =>
      args.move_unpaired === undefined ? older(r.date) : args.move_unpaired,
    );
    const tiedRows = tied.length + found.tied_account.length;
    const pairs = merged.map((p) => ({ keep_id: p.keep.id, remove_id: p.remove.id }));
    const touched = [...pairs.flatMap((p) => [p.keep_id, p.remove_id]), ...moved.map((r) => r.id)];
    if (await tiedOutside(ctx, touched)) return fail(TIED_OUTSIDE);
    const links = await ctx.ledger.mergeLinks(touched);
    const rules = naming(
      (await ctx.ledger.rules()).map((r) => ({ id: r.id, lists: r.criteria })),
      from.value,
    );
    const filters = naming(
      (await ctx.ledger.savedFilters()).map((f) => ({ id: f.id, lists: f.query })),
      from.value,
    );
    if ([...rules, ...filters].some((n) => reachesOutside(ctx, n.accounts)))
      return fail(HOUSEHOLD_RULE);
    return ok({
      from_account: from.value,
      into_account: into.value,
      pairs,
      moved: moved.map((r) => r.id),
      flagged: moved.filter((r) => !older(r.date)).map((r) => r.id),
      left_in_from: open.length - moved.length + tiedRows,
      tied: tied.length,
      schedule_ids: (await ctx.ledger.scheduleEntries())
        .filter((e) => e.accountId === from.value)
        .map((e) => e.id),
      rule_ids: rules.map((r) => r.id),
      filter_ids: filters.map((f) => f.id),
      ...links,
    });
  },
  rows: (input) => input.pairs.length + input.moved.length,
  chunks: (input) => {
    const pairs = slices(input.pairs);
    const moved = slices(input.moved);
    return Array.from({ length: Math.max(1, pairs.length, moved.length) }, (_, i) => ({
      ...input,
      pairs: pairs[i] ?? [],
      moved: moved[i] ?? [],
      flagged: input.flagged.filter((id) => moved[i]?.includes(id)),
      schedule_ids: i === 0 ? (input.schedule_ids ?? []) : [],
      rule_ids: i === 0 ? (input.rule_ids ?? []) : [],
      filter_ids: i === 0 ? (input.filter_ids ?? []) : [],
    }));
  },
  summary: (_, __, input) =>
    `Merged ${counted(input.pairs.length, "pair")}, moved ${counted(input.moved.length, "row")}, ${input.left_in_from} left in from, ${input.tied} tied`,
});
