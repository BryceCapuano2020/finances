import {
  type BillCard,
  type BillCardRow,
  type BillState,
  type IsoMonth,
  monthOf,
  type Snapshot,
} from "@finances/core";
import type { BudgetCell, MakeCell } from "./budget-cells.ts";
import { type IconKey, iconFor } from "./category-icon.ts";
import { shortDate } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";

export type BillStatusKey = "paid" | "late" | "unpaid";

export interface BudgetBillRow {
  key: string;
  id: string;
  opensId: string;
  name: string;
  icon: IconKey;
  opens: "bill" | "category" | null;
  month: IsoMonth;
  due: string | null;
  spent: string | null;
  amount: string | null;
  cell: BudgetCell | null;
  status: BillStatusKey | null;
  statusLabel: string | null;
  canTurnOff: boolean;
}

export interface BudgetBills {
  title: string;
  paid: string;
  rows: BudgetBillRow[];
}

const STATUS: Record<BillState, [BillStatusKey, string]> = {
  paid: ["paid", "Paid"],
  late: ["late", "Late"],
  upcoming: ["unpaid", "Unpaid"],
};

export interface BillCardContext {
  snapshot: Snapshot;
  money: MoneyFormat;
  cell: MakeCell;
  month: IsoMonth;
  readOnly: boolean;
}

const amountOf = (r: BillCardRow, { money, cell, readOnly }: BillCardContext) => {
  const { edit, label, amountCents, spentCents, kind } = r;
  const unplanned =
    edit?.kind === "plan" && kind !== "bill" && edit.lineCents === 0 && spentCents !== 0;
  if (!edit || (unplanned && readOnly))
    return {
      spent: null,
      amount: unplanned ? money.formatNet(spentCents) : money.formatDollars(amountCents),
      cell: null,
    };
  return {
    spent: unplanned ? money.formatNet(spentCents) : null,
    amount: null,
    cell: cell(`bill:${r.key}`, edit, label, unplanned ? 0 : amountCents),
  };
};

const billRow = (r: BillCardRow, context: BillCardContext): BudgetBillRow => {
  const { snapshot, month } = context;
  const { bill, categoryId: id, name } = r;
  const known = snapshot.categories.find((c) => c.id === id);
  const status = bill ? STATUS[bill.status] : null;
  return {
    key: r.key,
    id,
    opensId: bill?.marked ? bill.id : id,
    name,
    icon: iconFor(snapshot.categories, name, known?.group ?? ""),
    opens: bill ? "bill" : known ? "category" : null,
    month: bill ? monthOf(bill.dueDate) : month,
    due: bill ? shortDate(bill.dueDate) : null,
    ...amountOf(r, context),
    status: status?.[0] ?? null,
    statusLabel: status?.[1] ?? null,
    canTurnOff: !bill?.marked && !bill?.carried,
  };
};

export const budgetBills = (card: BillCard, context: BillCardContext): BudgetBills | null =>
  card.rows.length === 0
    ? null
    : {
        title: "Bills",
        paid: `${context.money.formatDollars(card.paidCents)} of ${context.money.formatDollars(card.totalCents)} paid`,
        rows: card.rows.map((r) => billRow(r, context)),
      };
