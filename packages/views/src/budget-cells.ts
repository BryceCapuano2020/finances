import { type CellEdit, formatCents } from "@finances/core";
import { centsToInput } from "./bill-money-input.ts";
import type { MoneyFormat } from "./format.ts";

export interface BudgetCell {
  key: string;
  name: string;
  text: string | null;
  input: string;
  editable: boolean;
}

export interface CellTarget {
  edit: CellEdit;
  name: string;
  shownCents: number;
}

export type CellTargets = Map<string, CellTarget>;

export const exactCents = (value: number): string => formatCents(value, { cents: true });

export const cellMaker =
  (money: MoneyFormat, targets: CellTargets, readOnly: boolean) =>
  (key: string, edit: CellEdit, name: string, shownCents: number): BudgetCell => {
    const stored = edit.kind === "bill" ? edit.priceCents : edit.lineCents;
    if (!readOnly) targets.set(key, { edit, name, shownCents });
    return {
      key,
      name,
      text: readOnly || stored > 0 ? money.formatDollars(shownCents) : null,
      input: shownCents > 0 ? centsToInput(shownCents) : "",
      editable: !readOnly,
    };
  };

export type MakeCell = ReturnType<typeof cellMaker>;
