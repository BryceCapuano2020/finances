import {
  addDays,
  type BudgetSettings,
  type IsoDate,
  type Snapshot,
  sinkingFunds,
} from "@finances/core";
import { centsToInput, plannedLabel } from "./bill-money-input.ts";
import type { BudgetCell } from "./budget-cells.ts";
import { type IconKey, iconFor } from "./category-icon.ts";
import { dateInputLabel } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";

export const FUND_DEFAULT_DAYS = 180;

export interface BudgetFund {
  id: string;
  name: string;
  icon: IconKey;
  due: IsoDate;
  dueLabel: string;
  target: BudgetCell;
  saved: string;
  monthly: string;
}

export interface BudgetFunds {
  title: string;
  rows: BudgetFund[];
  candidates: { id: string; name: string }[];
  defaultDue: IsoDate;
}

export const budgetFunds = (
  snapshot: Snapshot,
  settings: BudgetSettings,
  scheduled: Set<string>,
  today: IsoDate,
  money: MoneyFormat,
): BudgetFunds => {
  const plans = sinkingFunds(snapshot, today, settings);
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  const funds = settings.sinkingFunds.filter((f) => !scheduled.has(f.categoryId));
  const candidates = snapshot.categories.filter(
    (c) =>
      c.kind === "expense" &&
      !c.disabled &&
      c.variability === "non_monthly" &&
      !scheduled.has(c.id) &&
      !settings.sinkingFunds.some((f) => f.categoryId === c.id),
  );
  return {
    title: "Sinking funds",
    rows: funds.map((fund) => {
      const plan = plans.find((p) => p.categoryId === fund.categoryId);
      const category = byId.get(fund.categoryId);
      const name = category?.name ?? fund.categoryId;
      const due = plan?.nextDueDate ?? fund.dueDate;
      return {
        id: fund.categoryId,
        name,
        icon: iconFor(snapshot.categories, name, category?.group ?? ""),
        due,
        dueLabel: dateInputLabel(due),
        target: {
          key: `fund:${fund.categoryId}`,
          name: `${name} target`,
          text: plannedLabel(fund.targetCents),
          input: centsToInput(fund.targetCents),
          editable: true,
        },
        saved: money.formatDollars(plan?.savedCents ?? 0),
        monthly: money.formatDollars(plan?.monthlySetAsideCents ?? 0),
      };
    }),
    candidates: candidates.map((c) => ({ id: c.id, name: c.name })),
    defaultDue: addDays(today, FUND_DEFAULT_DAYS),
  };
};
