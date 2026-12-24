import {
  autoBudget,
  type BudgetLine,
  monthLines,
  plannedTotalCents,
  suggestBudget,
} from "@finances/core";
import { centsToInput, parsePlanned, plannedLabel } from "./bill-money-input.ts";
import { monthParam } from "./budget.ts";
import { type Params, prepare, type View, type ViewContext } from "./context.ts";

export interface SuggestedLine {
  id: string;
  name: string;
  text: string;
  input: string;
  error: string | null;
}

const typedText = (params: Params): Record<string, string> =>
  typeof params.draft === "object" && params.draft !== null
    ? (params.draft as Record<string, string>)
    : {};

export const suggestedLines = (context: ViewContext, params: Params = {}) => {
  const { snapshot, today, money } = prepare(context, params);
  const month = monthParam(params, today);
  const typed = monthLines(snapshot.budget, month);
  const draft = typedText(params);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const errors = new Map<string, string>();
  const lines: BudgetLine[] = suggestBudget(typed, autoBudget(snapshot, month)).map((line) => {
    const text = draft[line.categoryId]?.trim();
    if (text === undefined) return line;
    const parsed = parsePlanned(text);
    if (parsed.ok) return { ...line, month, plannedCents: parsed.cents };
    errors.set(line.categoryId, parsed.error);
    return line;
  });
  const written = [...typed, ...lines.map((l) => ({ ...l, month }))];
  return { month, typed, lines, written, names, errors, money };
};

export const budgetSuggest: View = (context, params) => {
  const { typed, lines, names, errors, money } = suggestedLines(context, params);
  return {
    title: "Suggested budget",
    planned: `${money.formatDollars(plannedTotalCents(typed, lines))} planned`,
    lines: lines.map(
      (l): SuggestedLine => ({
        id: l.categoryId,
        name: names.get(l.categoryId) ?? l.categoryId,
        text: plannedLabel(l.plannedCents),
        input: centsToInput(l.plannedCents),
        error: errors.get(l.categoryId) ?? null,
      }),
    ),
  };
};
