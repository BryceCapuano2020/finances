import {
  carriesOf,
  DEFAULT_WINDOW_DAYS,
  DUPLICATE_WINDOW_DAYS,
  invalidInput,
  isByHand,
  MAX_WINDOW_DAYS,
  pageLimit,
  paginate,
  readCursor,
  requireRef,
  arg as s,
} from "@finances/core";
import { countsOf, findPairs } from "../../../duplicates/pairing.ts";
import { accountNames } from "./load.ts";
import { FORMAT, PAGING, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const side = s.obj({ date: s.date(), merchant: s.str() });

const pair = s.obj({
  keep_id: s.str(),
  remove_id: s.str(),
  amount_cents: s.cents(),
  days_apart: s.int(0, 7),
  confidence: s.oneOf(["sure", "likely", "tied"]),
  carries: s.arr(s.str()),
  tied_with: s.opt(s.arr(s.str())),
  added_by_hand: s.opt(s.bool()),
  keep: side,
  remove: side,
});

export const findDuplicates = readTool({
  name: "find_duplicates",
  title: "Find duplicates",
  description: `Pairs same-amount rows within window_days, in one account or between two. Keeps the bank-feed row. In one account the pairs are the Duplicates screen's: sure, or tied when not sure (several best pairings, a row added_by_hand, or a bank row dated after the import ends). Between two accounts, sure: one best pairing, names agree. likely: names differ. tied: several best pairings, or a row added_by_hand. tied_with lists rivals. Without from and to, only_other counts all unpaired rows. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    account: s.str(),
    other_account: s.opt(s.str()),
    from: s.opt(s.date()),
    to: s.opt(s.date()),
    window_days: s.opt(s.int(0, MAX_WINDOW_DAYS)),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    counts: s.obj({
      sure: s.int(0, 1_000_000),
      likely: s.int(0, 1_000_000),
      tied: s.int(0, 1_000_000),
      only_account: s.int(0, 1_000_000),
      only_other: s.int(0, 1_000_000),
    }),
    pairs: s.arr(pair),
    next_cursor: s.nullable(s.str()),
  }),
  async run(args, ctx) {
    if (args.from && args.to && args.from > args.to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-01-31",
      });
    const named = accountNames((await ctx.ledger.accounts()).filter((a) => ctx.allows(a.id)));
    const account = requireRef(args.account, named, "account");
    const other = args.other_account ? requireRef(args.other_account, named, "account") : undefined;
    const found = await findPairs(ctx.ledger, {
      account,
      other,
      from: args.from,
      to: args.to,
      window: args.window_days ?? (other ? DEFAULT_WINDOW_DAYS : DUPLICATE_WINDOW_DAYS),
    });
    const pairs = found.pairs.map((p) =>
      isByHand(p.remove.id) || isByHand(p.keep.id)
        ? { ...p, confidence: "tied" as const, hand: true }
        : { ...p, hand: false },
    );
    const query = JSON.stringify({ ...args, cursor: undefined, limit: undefined });
    const offset = readCursor(args.cursor, query);
    const rows = pairs.slice(offset).map((p) => ({
      keep_id: p.keep.id,
      remove_id: p.remove.id,
      amount_cents: p.keep.amount_cents,
      days_apart: p.days,
      confidence: p.confidence,
      carries: carriesOf(p.remove, p.keep),
      ...(p.confidence === "tied" ? { tied_with: p.tied_with } : {}),
      ...(p.hand ? { added_by_hand: true } : {}),
      keep: { date: p.keep.date, merchant: p.keep.merchant },
      remove: { date: p.remove.date, merchant: p.remove.merchant },
    }));
    const page = paginate(rows, { limit: pageLimit(args.limit), offset, query });
    return {
      counts: countsOf({ ...found, pairs }),
      pairs: page.rows,
      next_cursor: page.next_cursor,
    };
  },
});
