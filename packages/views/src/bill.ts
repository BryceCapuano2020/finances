import { type BillView, billView, monthOf } from "@finances/core";
import { centsToInput } from "./bill-money-input.ts";
import { monthParam } from "./budget.ts";
import type { BudgetCell } from "./budget-cells.ts";
import { type IconKey, iconFor } from "./category-icon.ts";
import { type Params, prepare, text, type View, type ViewContext } from "./context.ts";
import { shortDate, shortDay } from "./dates.ts";

const STATUS: Record<BillView["status"] | "cleared", { key: string; label: string }> = {
  paid: { key: "paid", label: "Paid" },
  late: { key: "late", label: "Late" },
  upcoming: { key: "upcoming", label: "Upcoming" },
  cleared: { key: "upcoming", label: "Unpaid" },
};

export const billPage = (context: ViewContext, params: Params = {}) => {
  const { snapshot, today, money } = prepare(context, params);
  const month = monthParam(params, today);
  const current = monthOf(today);
  const id = text(params, "id") ?? "";
  const bill = billView(snapshot, month, today, id, { whole: money.whole });
  return { bill, snapshot, month, current, money, today };
};

export const bill: View = (context, params) => {
  const { bill: found, snapshot, month, current, money, today } = billPage(context, params);
  if (!found) return { missing: "Bill not found", page: null };
  const category = snapshot.categories.find((c) => c.id === found.categoryId);
  const readOnly = month < current;
  const planned = found.editPlanCents;
  const plan: BudgetCell | null = found.marked
    ? null
    : {
        key: "plan",
        name: found.name,
        text: readOnly || planned > 0 ? money.formatDollars(planned) : null,
        input: planned > 0 ? centsToInput(planned) : "",
        editable: !readOnly,
      };
  const icon: IconKey = iconFor(
    snapshot.categories,
    category?.name ?? found.name,
    category?.group ?? "",
  );
  return {
    missing: null,
    page: {
      name: found.name,
      icon,
      figure: {
        label: found.status === "paid" ? "Paid" : "Expected",
        value: money.formatDollars(found.shownCents),
      },
      merchant: found.payee,
      due: shortDate(found.dueDate),
      status: STATUS[found.cleared ? "cleared" : found.status],
      plan,
      category: category ? { id: category.id, name: category.name } : null,
      month,
      payments: found.payments.map((p) => ({
        id: p.id,
        date: shortDay(p.date, today),
        amount: money.formatDollars(p.shownCents),
      })),
      canNotABill: found.streamIds.length > 0,
    },
  };
};
