import {
  addDays,
  autoBudget,
  budgetFor,
  countedSpending,
  formatDollars,
  sinkingFunds,
  thirdPaycheck,
} from "@finances/core";
import { Fragment, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { YearStrip } from "../components/YearStrip.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { usePeriod } from "../hooks/usePeriod.ts";
import { budgetSections, fixedLeftCents, turnedOff } from "../lib/budget.ts";
import { EMPTY_SETTINGS, toggleOff } from "../lib/budgetView.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import { needsMonthCopy } from "../lib/edits.ts";
import { fixedChecklist } from "../lib/fixedChecklist.ts";
import { budgetMonth } from "../lib/periodView.ts";
import { BudgetTable } from "./budget/BudgetTable.tsx";
import { FixedChecklist } from "./budget/FixedChecklist.tsx";
import { PaceTiles } from "./budget/PaceTiles.tsx";
import { SinkingFunds } from "./budget/SinkingFunds.tsx";
import { SuggestBudget } from "./budget/SuggestBudget.tsx";
import { Switch } from "./budget/Switch.tsx";
import { TurnedOff } from "./budget/TurnedOff.tsx";

const FUND_DEFAULT_DAYS = 180;

export const Budget = () => {
  const { snapshot, today } = useData();
  const editors = useBudgetEditors();
  const [error, run] = useAction();
  const [period] = usePeriod();
  const [showUnused, setShowUnused] = useState(false);
  const [editing, setEditing] = useState(false);
  const month = budgetMonth(period);
  const settings = snapshot.budgetSettings ?? EMPTY_SETTINGS;
  const lines = budgetFor(snapshot, month);
  const empty = lines.length === 0;

  const sections = budgetSections(
    month,
    snapshot.categories,
    lines,
    countedSpending(snapshot, month),
    { off: settings.offCategoryIds, showUnused: showUnused || empty },
  );
  const suggested = autoBudget(snapshot, month);
  const suggestions = new Map(suggested.map((l) => [l.categoryId, l.plannedCents]));
  const third = thirdPaycheck(snapshot, month);

  return (
    <div className="one-col wide">
      <YearStrip />
      <PageHead title={`Budget ${monthLabel(month)}`} />
      <ErrorText message={error} />
      <PaceTiles month={month} billsLeftCents={fixedLeftCents(sections)} />
      {third ? (
        <p className="callout">
          Three paydays this month ({third.paydays.map(shortDate).join(", ")}). Send the third
          paycheck, {formatDollars(third.routeToSavingsCents)}, to savings.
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
          onClick={() => setEditing(!editing)}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      {empty ? (
        <SuggestBudget
          key={month}
          month={month}
          suggested={suggested}
          categories={snapshot.categories}
          onSave={(next) => run(() => editors.saveLines(month, next))}
          onCopy={
            needsMonthCopy(snapshot, month)
              ? () => run(() => editors.copyPrevious(month))
              : undefined
          }
        />
      ) : null}
      {sections.map((s) => (
        <Fragment key={s.key}>
          <BudgetTable
            section={s}
            unplanned={empty}
            editing={editing}
            suggestions={suggestions}
            onPlanned={(id, cents) => run(() => editors.savePlanned(month, id, cents))}
            onTurnOff={(id) => run(() => editors.saveSettings(toggleOff(settings, id)))}
          />
          {s.key === "fixed" ? (
            <FixedChecklist
              rows={fixedChecklist(snapshot.recurring, snapshot.categories, month, today)}
            />
          ) : null}
        </Fragment>
      ))}
      <TurnedOff
        categories={turnedOff(snapshot.categories, settings.offCategoryIds)}
        onTurnOn={(id) => run(() => editors.saveSettings(toggleOff(settings, id)))}
      />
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
