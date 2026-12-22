import {
  addDays,
  autoBudget,
  billsCardFigures,
  billsScheduled,
  billsView,
  budgetFor,
  categoryAverages,
  type IsoMonth,
  monthOf,
  type PlanSectionView,
  planViews,
  type SectionKey,
  sinkingFunds,
  suggestBudget,
  thirdPaycheck,
  type Variability,
} from "@finances/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { MonthHead } from "../components/PeriodControls.tsx";
import { useToast } from "../components/Toast.tsx";
import { Segmented } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { useEditors } from "../hooks/useEditors.ts";
import { usePeriod } from "../hooks/usePeriod.ts";
import { usePreferences } from "../hooks/usePreferences.ts";
import { turnedOff } from "../lib/budget.ts";
import { EMPTY_SETTINGS, toggleOff } from "../lib/budgetView.ts";
import { shortDate } from "../lib/dates.ts";
import { needsMonthCopy } from "../lib/edits.ts";
import { formatDollars, formatNet, viewOptions } from "../lib/format.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { budgetMonth, monthOnly, periodLabel } from "../lib/periodView.ts";
import { daysLeft, type PlanComparison, type PlanRow, unusedYearly } from "../lib/planView.ts";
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
  const { setBillAmount } = useEditors();
  const [error, run] = useAction();
  const toast = useToast();
  const [picked] = usePeriod();
  const period = monthOnly(picked, today);
  const [editing, setEditing] = useState(false);
  const [draftMonth, setDraftMonth] = useState<IsoMonth | null>(null);
  const [opened, setOpened] = useState<{ month: IsoMonth; copy: boolean } | null>(null);
  const [refocus, setRefocus] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const created = useRef(new Set<string>());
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

  const withHistory = useMemo(
    () =>
      new Set(
        categoryAverages(snapshot, month, today)
          .filter((a) => a.avgMonthCents > 0)
          .map((a) => a.categoryId),
      ),
    [snapshot, month, today],
  );
  const keep = new Set([
    ...withHistory,
    ...touched.filter((k) => k.startsWith(month)).map((k) => k.slice(month.length + 1)),
  ]);
  const byPlan = view === "plan";
  const groupOf = new Map(snapshot.categories.map((c) => [c.id, c.group]));
  const shownSnapshot = { ...snapshot, budgetSettings: { ...settings, offCategoryIds: shownOff } };
  const { shown: plan, everything } = planViews(shownSnapshot, month, {
    ...viewOptions(),
    showUnused: fresh,
    keep,
    averages: !byPlan,
    today,
    ...(historyFrom ? { historyFrom } : {}),
  });
  const withGroup = (r: PlanSectionView["rows"][number]): PlanRow => ({
    ...r,
    group: groupOf.get(r.id) ?? "",
  });
  const sectionOf = (key: SectionKey) => plan.sections.find((s) => s.key === key);
  const rowsOf = (key: SectionKey) => (sectionOf(key)?.rows ?? []).map(withGroup);
  const typed = snapshot.budget.filter((l) => l.month === month);
  const suggested = () => suggestBudget(typed, autoBudget(snapshot, month));
  const closed = month < monthOf(today);
  const savePlanned = (id: string, cents: number) => {
    const key = `${month}/${id}`;
    setTouched([...touched, key]);
    if (cents === 0 && created.current.delete(key)) return run(() => editors.removeLine(month, id));
    if (!typed.some((l) => l.categoryId === id)) created.current.add(key);
    return run(() => editors.savePlanned(month, id, cents));
  };
  const third = closed ? null : thirdPaycheck(snapshot, month);
  const variability = new Map<string, Variability>();
  for (const s of everything.sections)
    for (const r of s.rows) if (s.key !== "unplanned") variability.set(r.id, s.key);
  const everyRow = everything.sections.flatMap((s) => s.rows.map(withGroup));
  const bills = billsView(snapshot, month, today, viewOptions());
  const scheduled = billsScheduled(snapshot);
  const idleScheduled = (r: PlanRow) =>
    scheduled.has(r.id) && r.planCents === 0 && r.spentCents === 0;
  const neverUsedYearly = (r: PlanRow) =>
    variability.get(r.id) === "non_monthly" && unusedYearly(r);
  const idle = (r: PlanRow) => !r.billed && (idleScheduled(r) || neverUsedYearly(r));
  const groupRows = (key: SectionKey) =>
    rowsOf(key).filter(
      (r) => notHeld(r) && (key === "flexible" || key === "unplanned" || !idle(r)),
    );
  const fixedRows = rowsOf("fixed").filter(notHeld);
  const shownIds = new Set(
    (["fixed", "flexible", "non_monthly", "unplanned"] as const).flatMap((k) =>
      rowsOf(k)
        .filter((r) => k === "flexible" || k === "unplanned" || k === "fixed" || !idle(r))
        .map((r) => r.id),
    ),
  );
  const unusedRows = everyRow.filter(
    (r) =>
      !r.hidden &&
      (held?.includes(r.id) || !shownIds.has(r.id)) &&
      !(scheduled.has(r.id) && variability.get(r.id) === "non_monthly"),
  );
  const shared = {
    off: settings.offCategoryIds,
    month,
    view,
    editing,
    readOnly: closed,
    unbudgeted: plan.unbudgeted === true,
    onPlanned: savePlanned,
    onTurnOff: toggle,
  };
  const aside = (key: SectionKey): string | null => {
    const section = sectionOf(key);
    if (!section) return null;
    if (byPlan)
      return key === "unplanned" || section.unbudgeted
        ? formatNet(section.spentCents)
        : `${formatNet(section.spentCents)} of ${formatDollars(section.plannedCents)} planned`;
    return key === "non_monthly" ? formatNet(section.spentCents) : null;
  };
  const group = (key: "flexible" | "non_monthly") => {
    const found = sectionOf(key);
    return found && !drafting ? (
      <PlanGroup
        title={found.label}
        rows={groupRows(key)}
        aside={aside(key)}
        lumpy={key === "non_monthly"}
        {...shared}
      />
    ) : null;
  };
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
          top={plan.top}
          tile={plan.flexibleTile}
          closed={closed}
          billsLeftCents={bills.leftCents}
          days={daysLeft(month, today)}
          unbudgeted={plan.unbudgeted === true}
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
            suggested={suggested()}
            typed={typed}
            categories={snapshot.categories}
            onOpenChange={(open) => setDraftMonth(open ? month : null)}
            onSave={(next) => {
              setRefocus(true);
              const lines = [...typed, ...next];
              toast.show("Budget saved", {
                label: "Undo",
                run: () => run(() => editors.restoreLines(month, typed, lines)),
              });
              return run(() => editors.saveLines(month, lines));
            }}
            onCopy={opened?.copy ? () => run(() => editors.copyPrevious(month)) : undefined}
          />
        ) : null}
        {group("flexible")}
        <FixedChecklist
          figures={billsCardFigures(sectionOf("fixed"), bills)}
          rows={fixedRows}
          bills={bills.rows}
          month={month}
          readOnly={closed}
          editing={editing}
          off={settings.offCategoryIds}
          onPlanned={savePlanned}
          onAmount={(entryId, cents) => run(() => setBillAmount(entryId, cents, month))}
          onTurnOff={toggle}
        />
        {group("non_monthly")}
        {sectionOf("unplanned") && !drafting ? (
          <PlanGroup
            title="Unplanned"
            rows={groupRows("unplanned")}
            aside={aside("unplanned")}
            lumpy={!byPlan}
            quiet
            {...shared}
          />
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
