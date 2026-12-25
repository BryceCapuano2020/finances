import {
  billView,
  entryCharges,
  entryStatuses,
  monthOf,
  pageLimit,
  paginate,
  previousAmountCents,
  readCursor,
  type ScheduleEntry,
  arg as s,
  settlingRows,
  yearlyEntryCents,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const CADENCES = ["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "annual"] as const;

const MONTHS = {
  1: "monthly",
  2: "monthly",
  3: "quarterly",
  6: "annual",
  12: "annual",
} as const;

const cadenceName = (cadence: ScheduleEntry["cadence"]): (typeof CADENCES)[number] => {
  if (cadence.every === "week") return cadence.interval === 1 ? "weekly" : "biweekly";
  if (cadence.every === "month") return MONTHS[cadence.interval];
  return cadence.every === "half-month" ? "semimonthly" : "monthly";
};

const row = s.obj({
  stream_key: s.str(),
  merchant: s.str(),
  cadence: s.oneOf(CADENCES),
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
  payments: s.opt(
    s.arr(s.obj({ transaction_id: s.str(), date: s.date(), amount_cents: s.cents() })),
  ),
});

const EXACT = { whole: false };

const paymentsOf = (bill: ReturnType<typeof billView>, entryId: string) => {
  const own = bill?.payments.filter((p) => p.entryId === entryId) ?? [];
  return own.length
    ? {
        payments: own.map((p) => ({
          transaction_id: p.id,
          date: p.date,
          amount_cents: 0 - p.shownCents,
        })),
      }
    : {};
};

export const getRecurring = readTool({
  name: "get_recurring",
  title: "Recurring charges",
  description: `Recurring charges and income. Negative is money out. Ended ones are left out. Dismissed ones need include_dismissed. Now get_schedule, with exact cadences. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ include_dismissed: s.opt(s.bool()), ...PAGING, response_format: FORMAT }),
  output: s.obj({ currency: s.str(), ...pageOf(row) }),
  async run(input, ctx) {
    const snapshot = await loadSnapshot(ctx);
    const detailed = input.response_format === "detailed";
    const entries = (snapshot.schedule ?? []).filter(
      (e) =>
        (e.endsOn === null || e.endsOn >= ctx.today) &&
        (input.include_dismissed || e.state !== "dismissed"),
    );
    const rows = settlingRows(snapshot);
    const statuses = entryStatuses(entries, rows, ctx.today);
    const month = monthOf(ctx.today);
    const all = entries
      .map((entry) => {
        const previous = previousAmountCents(entry, rows);
        const bill =
          entry.amountCents < 0 ? billView(snapshot, month, ctx.today, entry.id, EXACT) : null;
        const decision =
          entry.state === "suggested"
            ? undefined
            : entry.state === "confirmed"
              ? ("confirmed" as const)
              : ("rejected" as const);
        return {
          stream_key: entry.id,
          merchant: entry.name,
          cadence: cadenceName(entry.cadence),
          amount_cents: entry.amountCents,
          yearly_cents: yearlyEntryCents(entry, ctx.today),
          ...(previous === null ? {} : { previous_amount_cents: previous }),
          next_date: statuses.get(entry.id)?.nextDue ?? null,
          ...(bill ? { bill_status: bill.status, bill_due_date: bill.dueDate } : {}),
          ...(decision ? { decision } : {}),
          ...(detailed
            ? {
                last_date: entryCharges(entry, rows)[0]?.date ?? null,
                category_id: entry.categoryId,
                account_id: entry.accountId,
                ...paymentsOf(bill, entry.id),
              }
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
