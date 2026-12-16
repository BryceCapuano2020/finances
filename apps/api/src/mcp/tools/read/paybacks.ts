import {
  monthOf,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
  unpairedPaybacks,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const row = s.obj({
  transaction_id: s.str(),
  date: s.date(),
  account_id: s.str(),
  merchant: s.str(),
  amount_cents: s.cents(),
  person: s.nullable(s.str()),
  suggestion: s.nullable(
    s.obj({ charge_id: s.str(), date: s.date(), merchant: s.str(), amount_cents: s.cents() }),
  ),
});

export const getPaybacks = readTool({
  name: "get_paybacks",
  title: "Unpaired paybacks",
  description: `Money in from a person with no charge linked, newest first, with the suggested charge. Pair with link_transactions kind payback. Month defaults to now. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ month: s.opt(s.month()), ...PAGING }),
  output: s.obj({ currency: s.str(), month: s.month(), total: s.int(0), ...pageOf(row) }),
  async run(input, ctx) {
    const month = input.month ?? monthOf(ctx.today);
    const snapshot = await loadSnapshot(ctx);
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
    const items = unpairedPaybacks(snapshot, month).map((u) => {
      const t = u.transaction;
      const charge = u.suggestion ? byId.get(u.suggestion.chargeId) : undefined;
      return {
        transaction_id: t.id,
        date: t.date,
        account_id: t.accountId,
        merchant: t.merchant,
        amount_cents: t.amountCents,
        person: u.person,
        suggestion: charge
          ? {
              charge_id: charge.id,
              date: charge.date,
              merchant: charge.merchant,
              amount_cents: charge.amountCents,
            }
          : null,
      };
    });
    const query = `paybacks:${month}`;
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    return {
      currency: CURRENCY,
      month,
      total: items.length,
      ...paginate(items.slice(offset, offset + limit + 1), { limit, offset, query }),
    };
  },
});
