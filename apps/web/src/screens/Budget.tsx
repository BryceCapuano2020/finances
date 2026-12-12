import {
  addDays,
  addMonths,
  autoBudget,
  budgetFor,
  categoryNormals,
  formatDollars,
  monthOf,
  netTransactions,
  sinkingFunds,
  thirdPaycheck,
} from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { budgetSections } from "../lib/budget.ts";
import { EMPTY_SETTINGS, toggleCap, withTarget } from "../lib/budgetView.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import { needsMonthCopy } from "../lib/edits.ts";
import { fixedChecklist } from "../lib/fixedChecklist.ts";
import { setParams, useLocation } from "../router.ts";
import { BudgetTable } from "./budget/BudgetTable.tsx";
import { FixedChecklist } from "./budget/FixedChecklist.tsx";
import { SavingsHeadline } from "./budget/SavingsHeadline.tsx";
import { SinkingFunds } from "./budget/SinkingFunds.tsx";
import { SuggestBudget } from "./budget/SuggestBudget.tsx";

const FUND_DEFAULT_DAYS = 180;

export const Budget = () => {
  const { snapshot, today } = useData();
  const editors = useBudgetEditors();
  const [error, run] = useAction();
  const { params } = useLocation();
  const month = params.get("m") ?? monthOf(today);
  const setMonth = (m: string) => setParams(new URLSearchParams({ m }), "push");
  const tried = useRef(new Set<string>());
  const settings = snapshot.budgetSettings ?? EMPTY_SETTINGS;
  const lines = budgetFor(snapshot, month);
  const empty = lines.length === 0;

  useEffect(() => {
    if (needsMonthCopy(snapshot, month) && !tried.current.has(month)) {
      tried.current.add(month);
      run(() => editors.copyPrevious(month));
    }
  }, [snapshot, month, editors, run]);

  const sections = budgetSections(month, snapshot.categories, lines, netTransactions(snapshot));
  const drifts = new Map(categoryNormals(snapshot, month).map((n) => [n.categoryId, n.driftCents]));
  const suggested = autoBudget(snapshot, month);
  const suggestions = new Map(suggested.map((l) => [l.categoryId, l.plannedCents]));
  const third = thirdPaycheck(snapshot, month);

  return (
    <div className="one-col wide">
      <PageHead title={`Budget ${monthLabel(month)}`}>
        <button
          type="button"
          className="btn ghost"
          aria-label="Previous month"
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn ghost"
          aria-label="Next month"
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </PageHead>
      <ErrorText message={error} />
      <SavingsHeadline
        snapshot={snapshot}
        month={month}
        settings={settings}
        onTarget={(cents) => run(() => editors.saveSettings(withTarget(settings, cents)))}
      />
      {third ? (
        <p className="callout">
          Three paydays this month ({third.paydays.map(shortDate).join(", ")}). Send the third
          paycheck, {formatDollars(third.routeToSavingsCents)}, to savings.
        </p>
      ) : null}
      {empty ? (
        <SuggestBudget
          key={month}
          month={month}
          suggested={suggested}
          categories={snapshot.categories}
          onSave={(next) => run(() => editors.saveLines(month, next))}
        />
      ) : null}
      {!empty
        ? sections.map((s) => (
            <Fragment key={s.key}>
              <BudgetTable
                section={s}
                settings={settings}
                drifts={drifts}
                suggestions={suggestions}
                onPlanned={(id, cents) => run(() => editors.savePlanned(month, id, cents))}
                onToggleCap={(id) => run(() => editors.saveSettings(toggleCap(settings, id)))}
              />
              {s.key === "fixed" ? (
                <FixedChecklist
                  rows={fixedChecklist(snapshot.recurring, snapshot.categories, month)}
                />
              ) : null}
            </Fragment>
          ))
        : null}
      <SinkingFunds
        plans={sinkingFunds(snapshot, today, settings)}
        settings={settings}
        categories={snapshot.categories}
        defaultDue={addDays(today, FUND_DEFAULT_DAYS)}
        onChange={(next) => run(() => editors.saveSettings(next))}
      />
    </div>
  );
};
