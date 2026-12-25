import {
  banksToReconnect,
  headlineFigures,
  includedFlexible,
  itemFor,
  latestCheckAt,
  monthOf,
  periodCompareAvailability,
  periodOf,
  reviewQueue,
  type SourceName,
  arg as s,
} from "@finances/core";
import { safeError } from "../../safe-error.ts";
import { bankChecks } from "./banks.ts";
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
  figures: s.opt(s.arr(s.json())),
});

const output = s.obj({
  currency: s.str(),
  month: s.str(),
  flexible_spent_cents: s.describe(
    s.cents(),
    "Spending this month in flexible categories. Excludes fixed bills; includes uncategorized spending.",
  ),
  usual_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  drift_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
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
      error: s.opt(s.str()),
      needs_reconnect: s.opt(s.arr(s.str())),
    }),
  ),
});

export const getOverview = readTool({
  name: "get_overview",
  title: "Overview of this month",
  description: `Start here. This month's spending against usual, projection, bills paid, saved, net worth, review count, insights and sync health. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ response_format: FORMAT }),
  output,
  async run(input, ctx) {
    const snapshot = await loadSnapshot(ctx);
    const figures = headlineFigures(snapshot, ctx.today, historyFrom(ctx));
    const detailed = input.response_format === "detailed";
    const usualKnown = periodCompareAvailability(
      includedFlexible(snapshot),
      periodOf("month", ctx.today),
      ctx.today,
      historyFrom(ctx),
    ).usual;
    const runs = await Promise.all(SYNCED.map((source) => ctx.ledger.lastSync(source)));
    // A run can succeed while skipping a bank whose login lapsed, so each connection is read too.
    const checks = await bankChecks(ctx);
    const granted =
      ctx.connection.accountIds === "all"
        ? []
        : (await ctx.ledger.accounts()).filter((a) => ctx.allows(a.id));
    const banks =
      ctx.connection.accountIds === "all"
        ? checks
        : checks.filter((c) => granted.some((a) => itemFor(a, [c])));
    const lapsed = banksToReconnect(banks);
    const limited = ctx.connection.accountIds !== "all";
    const bankError = runs.find((run) => run?.source === "plaid" && !run.ok)?.error;
    const named = (c: { institutionName: string }) =>
      bankError?.split("; ").some((note) => note.startsWith(`${c.institutionName}: `)) === true;
    const failing =
      limited &&
      (banks.some((c) => c.error || named(c)) || (bankError !== undefined && !checks.some(named)));
    const hoursSince = (at: string) =>
      Math.max(0, Math.round((Date.parse(ctx.now) - Date.parse(at)) / MS_PER_HOUR));
    return {
      currency: CURRENCY,
      month: monthOf(ctx.today),
      flexible_spent_cents: figures.spentCents,
      usual_cents: usualKnown ? figures.usualCents : null,
      drift_cents: usualKnown ? figures.driftCents : null,
      projected_month_end_cents: figures.projectedCents,
      bills_paid_cents: figures.billsPaidCents,
      saved_cents: figures.savedCents,
      net_worth_cents: figures.netWorthCents,
      review_count: reviewQueue(snapshot).length,
      insights: (ctx.connection.accountIds === "all" ? await ctx.ledger.insights() : []).map(
        (i) => ({
          key: i.key,
          title: i.title,
          ...(i.figures.length ? { figures: i.figures as never } : {}),
          ...(detailed ? { detail: i.detail, severity: i.severity, kind: i.kind } : {}),
        }),
      ),
      sync: runs.flatMap((run) => {
        const bankRun = run?.source === "plaid";
        const hidden =
          limited && !(bankRun ? banks.length : granted.some((a) => a.source === run?.source));
        if (!run || hidden) return [];
        const good = limited && bankRun ? !failing : run.ok;
        const ran = run.ok && !(limited && bankRun) ? run.finishedAt : null;
        const at = (bankRun ? latestCheckAt(banks) : null) ?? ran;
        return [
          {
            source: run.source,
            ok: good && !(bankRun && lapsed.length > 0),
            last_ok_at: at,
            age_hours: at === null ? null : hoursSince(at),
            ...(bankRun && lapsed.length > 0 ? { needs_reconnect: lapsed } : {}),
            ...(!bankRun && !run.ok && run.error && ctx.connection.accountIds === "all"
              ? { error: safeError(run.error) }
              : {}),
          },
        ];
      }),
    };
  },
});
