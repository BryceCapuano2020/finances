import { type Category, formatDollars, formatSigned, type Insight } from "@finances/core";

export interface InsightRow {
  label: string;
  number: string;
}

const figure = (insight: Insight, label: string): string => {
  const f = insight.figures.find((x) => x.label === label) ?? insight.figures[0];
  if (!f) return "";
  return f.cents !== undefined ? formatDollars(f.cents) : (f.value ?? "");
};

const cents = (insight: Insight, label: string): number =>
  insight.figures.find((f) => f.label === label)?.cents ?? 0;

const KNOWN: { prefix: string; label: string; figure: string }[] = [
  { prefix: "budget_drift:paydays", label: "Paydays", figure: "Paydays" },
  { prefix: "budget_drift:rollover", label: "Rollover", figure: "Last change" },
  { prefix: "cash_savings:idle_cash", label: "Idle cash", figure: "Idle" },
  { prefix: "cash_savings:goal_pace", label: "Goal pace", figure: "Recent per month" },
  { prefix: "data_hygiene:duplicate_rules", label: "Duplicate rules", figure: "Copies" },
  { prefix: "data_hygiene:generic_merchant", label: "Generic merchant", figure: "Transactions" },
  { prefix: "data_hygiene:uncategorized", label: "Uncategorized", figure: "Amount" },
];

export const insightRow = (insight: Insight, categories: Category[]): InsightRow => {
  if (insight.key.startsWith("budget_drift:fixed:")) {
    const name = categories.find((c) => c.id === insight.subjectIds[0])?.name ?? "Budget";
    return {
      label: `${name} budget`,
      number: formatSigned(cents(insight, "Budget") - cents(insight, "Median actual")),
    };
  }
  const known = KNOWN.find((k) => insight.key.startsWith(k.prefix));
  if (known) return { label: known.label, number: figure(insight, known.figure) };
  return { label: insight.figures[0]?.label ?? "", number: figure(insight, "") };
};
