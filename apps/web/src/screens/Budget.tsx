import {
  addDays,
  autoBudget,
  billsLeftCents,
  billsPaid,
  budgetFor,
  categoryAverages,
  countedSpending,
  flexibleAverage,
  type IsoMonth,
  monthOf,
  projectedFlexibleCents,
  sinkingFunds,
  thirdPaycheck,
} from "@finances/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead, Segmented } from "../components/ui.tsx";
import { YearStrip } from "../components/YearStrip.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { usePeriod } from "../hooks/usePeriod.ts";
import { usePreferences } from "../hooks/usePreferences.ts";
import { budgetSections, fillEmpty, turnedOff } from "../lib/budget.ts";
import { EMPTY_SETTINGS, toggleOff } from "../lib/budgetView.ts";
import { shortDate } from "../lib/dates.ts";
import { needsMonthCopy } from "../lib/edits.ts";
import { billRows } from "../lib/fixedChecklist.ts";
import { formatDollars } from "../lib/format.ts";
import { projectedVisible } from "../lib/hero.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { budgetMonth, monthOnly, periodLabel } from "../lib/periodView.ts";
import {
  daysLeft,
  hiddenRow,
  type PlanComparison,
  type PlanRow,
  planRows,
  planSpending,
  planTotals,
  uncategorizedRow,
} from "../lib/planView.ts";
import { FixedChecklist } from "./budget/FixedChecklist.tsx";
import { PlanGroup } from "./budget/PlanGroup.tsx";
import { PlanTiles } from "./budget/PlanTiles.tsx";
import { SinkingFunds } from "./budget/SinkingFunds.tsx";
import { SuggestBudget } from "./budget/SuggestBudget.tsx";
import { Switch } from "./budget/Switch.tsx";
import { TurnedOff } from "./budget/TurnedOff.tsx";

const FUND_DEFAULT_DAYS = 180;
const VIEWS: Record<string, PlanComparison> = {
  "Against avg month": "avg",
  "Against plan": "plan",
};
const VIEW_LABELS = Object.keys(VIEWS);
const labelOf = (view: PlanComparison) =>
  VIEW_LABELS.find((label) => VIEWS[label] === view) ?? "Against avg month";

export const Budget = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const snapshot = coreSnapshot(webSnapshot);
  const editors = useBudgetEditors();
  const [error, run] = useAction();
  const [picked] = usePeriod();
  const period = monthOnly(picked, today);
  const [showUnused, setShowUnused] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftMonth, setDraftMonth] = useState<IsoMonth | null>(null);
  const [opened, setOpened] = useState<{ month: IsoMonth; copy: boolean } | null>(null);
  const [refocus, setRefocus] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [kept, setKept] = useState<string[]>([]);
  const [touched, setTouched] = useState<string[]>([]);
  const preferences = usePreferences();
  const view = preferences.values.planCompare;
  const month = budgetMonth(period);
  const settings = snapshot.budgetSettings ?? EMPTY_SETTINGS;
  const shownOff = settings.offCategoryIds.filter((id) => !kept.includes(id));
  const toggle = (id: string) => {
    if (editing && !settings.offCategoryIds.includes(id)) setKept([...kept, id]);
    return run(() => editors.saveSettings(toggleOff(settings, id)));
  };
  const lines = budgetFor(snapshot, month);
  const empty = lines.length === 0;
  if (empty && opened?.month !== month)
    setOpened({ month, copy: needsMonthCopy(webSnapshot, month) });
  const fresh = (empty || opened?.month === month) && month >= monthOf(today);
  const drafting = fresh && draftMonth === month;

  const averages = useMemo(
    () => new Map(categoryAverages(snapshot, month, today).map((a) => [a.categoryId, a])),
    [snapshot, month, today],
  );
  const spending = planSpending(snapshot.categories, countedSpending(snapshot, month, true));
  const withHistory = useMemo(
    () => new Set([...averages].filter(([, a]) => a.avgMonthCents > 0).map(([id]) => id)),
    [averages],
  );
  const keep = new Set([
    ...withHistory,
    ...touched.filter((k) => k.startsWith(month)).map((k) => k.slice(month.length + 1)),
  ]);
  const sections = budgetSections(month, snapshot.categories, lines, spending, {
    off: shownOff,
    showUnused: showUnused || fresh,
    keep,
  });
  const typed = snapshot.budget.filter((l) => l.month === month);
  const suggested = fillEmpty(typed, autoBudget(snapshot, month));
  const closed = month < monthOf(today);
  const savePlanned = (id: string, cents: number) => {
    setTouched([...touched, `${month}/${id}`]);
    return run(() => editors.savePlanned(month, id, cents));
  };
  const third = closed ? null : thirdPaycheck(snapshot, month);
  const groups = sections
    .filter((s) => s.key !== "fixed")
    .map((s) => ({ section: s, rows: planRows(s, averages) }));
  const lostRow = uncategorizedRow(snapshot.categories, averages, spending);
  const flexibleRows = [
    ...(groups.find((g) => g.section.key === "flexible")?.rows ?? []),
    ...(lostRow ? [lostRow] : []),
  ];
  const flexAverage = flexibleAverage(snapshot, month, today, historyFrom);
  const bills = billRows(snapshot, month, today, shownOff, spending, showUnused || fresh);
  const billed = new Set(bills.map((b) => b.id));
  const scheduled = new Set(snapshot.recurring.map((s) => s.categoryId ?? ""));
  const hiddenFlexible = hiddenRow(
    snapshot.categories,
    averages,
    spending,
    settings.offCategoryIds,
    showUnused,
  );
  const hiddenRows = hiddenFlexible ? [hiddenFlexible] : [];
  const idleScheduled = (r: PlanRow) =>
    !showUnused && scheduled.has(r.id) && r.plannedCents === 0 && r.spentCents === 0;
  const group = (key: string) => {
    const found = groups.find((g) => g.section.key === key);
    return found && !drafting ? (
      <PlanGroup
        title={found.section.label}
        rows={
          found.section.key === "flexible"
            ? [...found.rows, ...(lostRow ? [lostRow] : []), ...hiddenRows]
            : found.rows.filter((r) => !billed.has(r.id) && !idleScheduled(r))
        }
        off={settings.offCategoryIds}
        {...(found.section.key === "flexible" ? { average: flexAverage } : {})}
        month={month}
        view={view}
        editing={editing}
        readOnly={closed}
        onPlanned={savePlanned}
        onTurnOff={toggle}
      />
    ) : null;
  };
  const sums = billsPaid(snapshot, month, today);
  useEffect(() => {
    if (!refocus || drafting) return;
    const cell = root.current?.querySelector<HTMLElement>(
      'button[aria-label^="Edit plan for"], button[aria-label^="Set plan for"]',
    );
    (cell ?? root.current?.querySelector<HTMLElement>("h1"))?.focus();
    setRefocus(false);
  }, [refocus, drafting]);

  return (
    <div className="one-col wide" ref={root}>
      <YearStrip kinds={["month"]} />
      <PageHead title={periodLabel(period)}>
        <Segmented
          label="Compare against"
          options={VIEW_LABELS}
          value={labelOf(view)}
          onChange={(label) => run(() => preferences.save({ planCompare: VIEWS[label] ?? "avg" }))}
        />
      </PageHead>
      <ErrorText message={error} />
      <PlanTiles
        view={view}
        totals={planTotals(
          flexibleRows.filter((r) => !settings.offCategoryIds.includes(r.id)),
          flexAverage,
        )}
        closed={closed}
        projectedCents={
          projectedVisible(today)
            ? projectedFlexibleCents(snapshot, month, today, "usual", historyFrom)
            : null
        }
        billsLeftCents={billsLeftCents(snapshot, month, today)}
        days={daysLeft(month, today)}
      />
      {third ? (
        <p className="callout split">
          <span>Third paycheck {shortDate(third.paydays.at(-1) ?? month)}</span>
          <strong className="num">{formatDollars(third.routeToSavingsCents)} to savings</strong>
        </p>
      ) : null}
      <div className="budget-tools">
        <Switch
          label="Show unused"
          name="Show unused"
          checked={showUnused}
          onChange={() => setShowUnused(!showUnused)}
        />
        <button
          type="button"
          className="btn ghost"
          aria-pressed={editing}
          onClick={() => {
            setEditing(!editing);
            setKept([]);
          }}
        >
          {editing ? "Done" : "Turn off"}
        </button>
      </div>
      {fresh && (typed.length === 0 || drafting) ? (
        <SuggestBudget
          key={month}
          month={month}
          suggested={suggested}
          typed={typed}
          categories={snapshot.categories}
          onOpenChange={(open) => setDraftMonth(open ? month : null)}
          onSave={(next) => {
            setRefocus(true);
            return run(() => editors.saveLines(month, [...typed, ...next]));
          }}
          onCopy={opened?.copy ? () => run(() => editors.copyPrevious(month)) : undefined}
        />
      ) : null}
      {group("flexible")}
      <FixedChecklist
        rows={bills}
        month={month}
        readOnly={closed}
        editing={editing}
        off={settings.offCategoryIds}
        paidCents={sums.paidCents}
        totalCents={sums.totalCents}
        onPlanned={savePlanned}
        onTurnOff={toggle}
      />
      {group("non_monthly")}
      <TurnedOff categories={turnedOff(snapshot.categories, shownOff)} onTurnOn={toggle} />
      <SinkingFunds
        plans={sinkingFunds(snapshot, today, settings)}
        settings={settings}
        scheduled={scheduled}
        categories={snapshot.categories}
        defaultDue={addDays(today, FUND_DEFAULT_DAYS)}
        onChange={(next) => run(() => editors.saveSettings(next))}
      />
    </div>
  );
};
