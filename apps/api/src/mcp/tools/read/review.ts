import {
  type PaybackLink,
  pageLimit,
  paginate,
  readCursor,
  reviewQueueIn,
  arg as s,
} from "@finances/core";
import { loadHistory, loadSnapshot } from "./load.ts";
import { CURRENCY, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";
import { netCost, paidBackOf } from "./transactions.ts";

const match = s.obj({ other_id: s.str(), confirmed: s.bool() });

const row = s.obj({
  transaction_id: s.str(),
  reason: s.oneOf(["review", "refund", "payback"]),
  date: s.date(),
  account_id: s.str(),
  merchant: s.str(),
  amount_cents: s.cents(),
  category_id: s.nullable(s.str()),
  category_name: s.nullable(s.str()),
  suggestions: s.arr(s.obj({ category_id: s.str(), name: s.str() })),
  transfer_match: s.opt(match),
  payback_match: s.opt(match),
  payback_suggestion: s.opt(s.obj({ charge_id: s.str() })),
  payback: s.opt(netCost),
});

export const getReviewQueue = readTool({
  name: "get_review_queue",
  title: "Review queue",
  description: `Transactions awaiting review, newest first, with suggested categories and linked transfers or paybacks. A refund item is a large credit to decide on. A payback item is money in from a person, with the charge it likely covered in payback_suggestion.charge_id; confirm with link_transactions. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    month: s.describe(s.opt(s.month()), "Only items dated in this month, like 2030-11."),
    ...PAGING,
  }),
  output: s.obj({ currency: s.str(), total: s.int(0), ...pageOf(row) }),
  async run(input, ctx) {
    const snapshot = await (input.month ? loadHistory(ctx) : loadSnapshot(ctx));
    const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
    const queue = reviewQueueIn(snapshot, input.month);
    const paidBack = paidBackOf(snapshot);
    const paybacks = (id: string): PaybackLink | undefined =>
      snapshot.paybackLinks?.find((l) => l.chargeId === id || l.paybackId === id);
    const items = queue.map((item) => {
      const t = item.transaction;
      const pair = snapshot.transferPairs?.find((p) => p.outId === t.id || p.inId === t.id);
      const payback = paybacks(t.id);
      return {
        transaction_id: t.id,
        reason: item.kind,
        date: t.date,
        account_id: t.accountId,
        merchant: t.merchant,
        amount_cents: t.amountCents,
        ...paidBack(t),
        category_id: t.categoryId,
        category_name: t.categoryId ? (names.get(t.categoryId) ?? null) : null,
        suggestions: item.suggestions.map((id) => ({ category_id: id, name: names.get(id) ?? id })),
        ...(pair
          ? {
              transfer_match: {
                other_id: pair.outId === t.id ? pair.inId : pair.outId,
                confirmed: pair.confirmed,
              },
            }
          : {}),
        ...(item.match ? { payback_suggestion: { charge_id: item.match.chargeId } } : {}),
        ...(payback
          ? {
              payback_match: {
                other_id: payback.chargeId === t.id ? payback.paybackId : payback.chargeId,
                confirmed: payback.confirmed,
              },
            }
          : {}),
      };
    });
    const query = input.month ? `review:${input.month}` : "review";
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    return {
      currency: CURRENCY,
      total: items.length,
      ...paginate(items.slice(offset, offset + limit + 1), { limit, offset, query }),
    };
  },
});
