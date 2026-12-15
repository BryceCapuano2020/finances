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
  planFigure,
  planSums,
  sinkingFunds,
  thirdPaycheck,
  type Variability,
} from "@finances/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { MonthHead } from "../components/PeriodControls.tsx";
import { Segmented } from "../components/ui.tsx";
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
import { coreSnapshot } from "../lib/merchant.ts";
import { budgetMonth, monthOnly, periodLabel } from "../lib/periodView.ts";
import {
  planTotals as avgTotals,
  daysLeft,
  hiddenRow,
  type PlanComparison,
  type PlanRow,
  planRows,
  planSpending,
  uncategorizedRow,
  unusedYearly,
} from "../lib/planView.ts";
import { FixedChecklist } from "./budget/FixedChecklist.tsx";
import { PlanGroup } from "./budget/PlanGroup.tsx";
import { PlanTiles } from "./budget/PlanTiles.tsx";
import { SinkingFunds } from "./budget/SinkingFunds.tsx";
import { SuggestBudget } from "./budget/SuggestBudget.tsx";
import { TurnedOff } from "./budget/TurnedOff.tsx";
import { Unused } from "./budget/Unused.tsx";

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
  const [editing, setEditing] = useState(false);
  const [draftMonth, setDraftMonth] = useState<IsoMonth | null>(null);
  const [opened, setOpened] = useState<{ month: IsoMonth; copy: boolean } | null>(null);
  const [refocus, setRefocus] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState<{ month: IsoMonth; ids: string[] } | null>(null);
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
  const held = pinned?.month === month ? pinned.ids : null;
  const notHeld = (r: { id: string }) => !held?.includes(r.id);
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
  const sectionsFor = (showUnused: boolean) =>
    budgetSections(month, snapshot.categories, lines, spending, {
      off: shownOff,
      showUnused,
      keep,
    });
  const sections = sectionsFor(fresh);
  const typed = snapshot.budget.filter((l) => l.month === month);
  const suggested = fillEmpty(typed, autoBudget(snapshot, month));
  const closed = month < monthOf(today);
  const savePlanned = (id: string, cents: number) => {
    setTouched([...touched, `${month}/${id}`]);
    return run(() => editors.savePlanned(month, id, cents));
  };
  const third = closed ? null : thirdPaycheck(snapshot, month);
  const variability = new Map<string, Variability>();
  const everyRow = sectionsFor(true).flatMap((s) =>
    planRows(s, averages).map((row) => {
      variability.set(row.id, s.key);
      return row;
    }),
  );
  const groups = sections
    .filter((s) => s.key !== "fixed")
    .map((s) => ({ section: s, rows: planRows(s, averages) }));
  const lostRow = uncategorizedRow(snapshot.categories, averages, spending);
  const flexibleRows = [
    ...(groups.find((g) => g.section.key === "flexible")?.rows ?? []),
    ...(lostRow ? [lostRow] : []),
  ];
  const flexAverage = flexibleAverage(snapshot, month, today, historyFrom);
  const allBills = billRows(snapshot, month, today, shownOff, spending, fresh);
  const bills = allBills.filter(notHeld);
  const billed = new Set(allBills.map((b) => b.id));
  const scheduled = new Set(snapshot.recurring.map((s) => s.categoryId ?? ""));
  const hiddenFlexible = hiddenRow(
    snapshot.categories,
    averages,
    spending,
    settings.offCategoryIds,
    fresh,
  );
  const hiddenRows = hiddenFlexible ? [hiddenFlexible] : [];
  const idleScheduled = (r: PlanRow) =>
    scheduled.has(r.id) && r.plannedCents === 0 && r.spentCents === 0;
  const neverUsedYearly = (r: PlanRow) =>
    variability.get(r.id) === "non_monthly" && unusedYearly(r);
  const idle = (r: PlanRow) => idleScheduled(r) || neverUsedYearly(r);
  const shownIds = new Set([
    ...allBills.map((b) => b.id),
    ...groups.flatMap((g) => g.rows.filter((r) => !idle(r)).map((r) => r.id)),
    ...flexibleRows.map((r) => r.id),
  ]);
  const unusedRows = everyRow.filter(
    (r) =>
      (held?.includes(r.id) || !shownIds.has(r.id)) &&
      !shownOff.includes(r.id) &&
      !(scheduled.has(r.id) && variability.get(r.id) === "non_monthly"),
  );
  const groupRows = (key: Variability) => {
    const found = groups.find((g) => g.section.key === key);
    if (!found) return [];
    return key === "flexible"
      ? [...found.rows.filter(notHeld), ...(lostRow ? [lostRow] : []), ...hiddenRows]
      : found.rows.filter((r) => !billed.has(r.id) && !idle(r) && notHeld(r));
  };
  const byPlan = view === "plan";
  const planned = (key: Variability) => (r: PlanRow) =>
    settings.offCategoryIds.includes(r.id) || planFigure({ ...r, variability: key }) !== null;
  const unplanned = byPlan
    ? (["flexible", "non_monthly"] as const).flatMap((key) =>
        groupRows(key).filter((r) => !planned(key)(r)),
      )
    : [];
  const shared = {
    off: settings.offCategoryIds,
    month,
    view,
    editing,
    readOnly: closed,
    onPlanned: savePlanned,
    onTurnOff: toggle,
  };
  const group = (key: Variability) => {
    const found = groups.find((g) => g.section.key === key);
    const rows = groupRows(key);
    return found && !drafting ? (
      <PlanGroup
        title={found.section.label}
        rows={byPlan ? rows.filter(planned(key)) : rows}
        {...(key === "flexible" ? { average: flexAverage } : {})}
        lumpy={key === "non_monthly"}
        {...shared}
      />
    ) : null;
  };
  const counted = (r: { id: string }) => !settings.offCategoryIds.includes(r.id);
  const planTotals = planSums([
    ...groupRows("flexible")
      .filter(counted)
      .map((r) => ({ ...r, variability: "flexible" as const })),
    ...groupRows("non_monthly")
      .filter(counted)
      .map((r) => ({ ...r, variability: "non_monthly" as const })),
    ...bills
      .filter(counted)
      .map((b) => ({ ...b, rolloverCents: 0, variability: "fixed" as const })),
  ]);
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
      <MonthHead title={periodLabel(period)}>
        <button
          type="button"
          className="btn ghost choose-categories"
          aria-pressed={editing}
          onClick={() => {
            setEditing(!editing);
            setKept([]);
          }}
        >
          {editing ? "Done" : "Choose categories"}
        </button>
        <Segmented
          label="Compare against"
          options={VIEW_LABELS}
          value={labelOf(view)}
          onChange={(label) => run(() => preferences.save({ planCompare: VIEWS[label] ?? "avg" }))}
        />
      </MonthHead>
      <ErrorText message={error} />
      <div className="swap" key={`${month}:${view}`}>
        <PlanTiles
          view={view}
          totals={avgTotals(flexibleRows.filter(counted), flexAverage)}
          plan={planTotals}
          closed={closed}
          billsLeftCents={billsLeftCents(snapshot, month, today)}
          days={daysLeft(month, today)}
        />
        {third ? (
          <p className="callout split">
            <span>Third paycheck {shortDate(third.paydays.at(-1) ?? month)}</span>
            <strong className="num">{formatDollars(third.routeToSavingsCents)} to savings</strong>
          </p>
        ) : null}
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
        {unplanned.length > 0 && !drafting ? (
          <PlanGroup title="Unplanned" rows={unplanned} quiet {...shared} />
        ) : null}
        <Unused
          count={unusedRows.length}
          open={held !== null}
          onToggle={() => setPinned(held ? null : { month, ids: unusedRows.map((r) => r.id) })}
        >
          <PlanGroup
            title="Unused"
            rows={unusedRows}
            typeOf={(id) => variability.get(id)}
            {...shared}
          />
        </Unused>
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
    </div>
  );
};
