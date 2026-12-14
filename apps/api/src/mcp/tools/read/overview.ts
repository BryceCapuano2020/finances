import { headlineFigures, monthOf, reviewQueue, type SourceName, arg as s } from "@finances/core";
import { historyFrom, loadSnapshot } from "./load.ts";
import { CURRENCY, FORMAT, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const SYNCED: SourceName[] = ["plaid", "monarch"];
const MS_PER_HOUR = 3_600_000;

const insight = s.obj({
  key: s.str(),
  title: s.str(),
  detail: s.opt(s.str()),
  severity: s.opt(s.oneOf(["info", "warn", "act"])),
  kind: s.opt(s.oneOf(["budget_drift", "cash_savings", "data_hygiene"])),
});

const output = s.obj({
  currency: s.str(),
  month: s.str(),
  flexible_spent_cents: s.describe(
    s.cents(),
    "Spending this month in flexible categories. Leaves out fixed bills and uncategorized spending, so it can be below get_spending total_cents.",
  ),
  usual_cents: s.cents(),
  drift_cents: s.cents(),
  projected_month_end_cents: s.nullable(s.cents()),
  bills_paid_cents: s.cents(),
  saved_cents: s.cents(),
  net_worth_cents: s.cents(),
  review_count: s.int(0),
  insights: s.arr(insight),
  sync: s.arr(
    s.obj({
      source: s.str(),
      ok: s.bool(),
      last_ok_at: s.nullable(s.str()),
      age_hours: s.nullable(s.int(0)),
    }),
  ),
});

export const getOverview = readTool({
  name: "get_overview",
  title: "Overview of this month",
  description: `Start here. Returns this month's spending against the usual, the month-end projection, bills paid, saved, net worth, the review count, open insights and sync health. Figures are the ones the app shows. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ response_format: FORMAT }),
  output,
  async run(input, ctx) {
    const snapshot = await loadSnapshot(ctx);
    const figures = headlineFigures(snapshot, ctx.today, historyFrom(ctx));
    const detailed = input.response_format === "detailed";
    const runs = await Promise.all(SYNCED.map((source) => ctx.ledger.lastSync(source)));
    return {
      currency: CURRENCY,
      month: monthOf(ctx.today),
      flexible_spent_cents: figures.spentCents,
      usual_cents: figures.usualCents,
      drift_cents: figures.spentCents - figures.usualCents,
      projected_month_end_cents: figures.projectedCents,
      bills_paid_cents: figures.billsPaidCents,
      saved_cents: figures.savedCents,
      net_worth_cents: figures.netWorthCents,
      review_count: reviewQueue(snapshot).length,
      insights: (await ctx.ledger.insights()).map((i) => ({
        key: i.key,
        title: i.title,
        ...(detailed ? { detail: i.detail, severity: i.severity, kind: i.kind } : {}),
      })),
      sync: runs.flatMap((run) =>
        run
          ? [
              {
                source: run.source,
                ok: run.ok,
                last_ok_at: run.ok ? run.finishedAt : null,
                age_hours: run.ok
                  ? Math.max(
                      0,
                      Math.round((Date.parse(ctx.now) - Date.parse(run.finishedAt)) / MS_PER_HOUR),
                    )
                  : null,
              },
            ]
          : [],
      ),
    };
  },
});
