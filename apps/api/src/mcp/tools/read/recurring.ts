import {
  billView,
  liveStreams,
  monthOf,
  pageLimit,
  paginate,
  previousAmountCents,
  readCursor,
  arg as s,
  yearlyCents,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const row = s.obj({
  stream_key: s.str(),
  merchant: s.str(),
  cadence: s.oneOf(["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "annual"]),
  amount_cents: s.cents(),
  yearly_cents: s.cents(),
  previous_amount_cents: s.opt(s.cents()),
  next_date: s.nullable(s.date()),
  bill_status: s.opt(s.oneOf(["paid", "late", "upcoming"])),
  bill_due_date: s.opt(s.date()),
  decision: s.opt(s.oneOf(["confirmed", "rejected"])),
  last_date: s.opt(s.nullable(s.date())),
  category_id: s.opt(s.nullable(s.str())),
  account_id: s.opt(s.nullable(s.str())),
});

export const getRecurring = readTool({
  name: "get_recurring",
  title: "Recurring charges",
  description: `Recurring charges and income with cadence, next date, yearly cost and any change in amount. Negative is money out. Stopped streams are left out. Dismissed ones need include_dismissed. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ include_dismissed: s.opt(s.bool()), ...PAGING, response_format: FORMAT }),
  output: s.obj({ currency: s.str(), ...pageOf(row) }),
  async run(input, ctx) {
    const snapshot = await loadSnapshot(ctx);
    const decisions = new Map(
      (await ctx.ledger.recurringDecisions()).map((d) => [d.streamKey, d.decision]),
    );
    const detailed = input.response_format === "detailed";
    const all = liveStreams(
      snapshot.recurring.map(({ rejected: _, ...st }) => st),
      ctx.today,
    )
      .filter((st) => input.include_dismissed || decisions.get(st.id) !== "rejected")
      .map((st) => {
        const previous = previousAmountCents(st, snapshot.transactions);
        const decision = decisions.get(st.id);
        const month = monthOf(ctx.today);
        const bill =
          st.amountCents >= 0
            ? null
            : (billView(snapshot, month, ctx.today, st.id) ??
              (st.categoryId ? billView(snapshot, month, ctx.today, st.categoryId) : null));
        return {
          stream_key: st.id,
          merchant: st.merchant,
          cadence: st.cadence,
          amount_cents: st.amountCents,
          yearly_cents: yearlyCents(st),
          ...(previous === null ? {} : { previous_amount_cents: previous }),
          next_date: st.nextDate,
          ...(bill ? { bill_status: bill.status, bill_due_date: bill.dueDate } : {}),
          ...(decision ? { decision } : {}),
          ...(detailed
            ? { last_date: st.lastDate, category_id: st.categoryId, account_id: st.accountId }
            : {}),
        };
      })
      .sort(
        (a, b) =>
          Math.abs(b.yearly_cents) - Math.abs(a.yearly_cents) ||
          a.stream_key.localeCompare(b.stream_key),
      );
    const query = JSON.stringify({ dismissed: input.include_dismissed === true });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    return {
      currency: CURRENCY,
      ...paginate(all.slice(offset, offset + limit + 1), { limit, offset, query }),
    };
  },
});
