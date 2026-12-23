import type { Insight, SavedFilter } from "@finances/core";

const insights: Insight[] = [
  {
    key: "budget_drift:fixed:rent:2026-12",
    kind: "budget_drift",
    severity: "act",
    title: "Rent budget is $500 below what you pay",
    detail: "The rent line has been $2,000 for three months. Raise the budget to match.",
    label: "Rent",
    link: "/budget",
    figures: [
      { label: "Budget", cents: 150_000 },
      { label: "Avg month", cents: 200_000 },
    ],
    subjectIds: ["rent"],
  },
  {
    key: "cash_savings:idle_cash:2026-12",
    kind: "cash_savings",
    severity: "warn",
    title: "Checking holds $9,800 above the buffer",
    detail: "A one month buffer is $5,000. Move the rest to savings.",
    label: "Idle cash",
    link: "/wealth",
    figures: [
      { label: "Idle", cents: 980_000 },
      { label: "Missed per month", cents: 3_300 },
    ],
    subjectIds: ["checking"],
  },
];

export const demoSavedFilters = (): SavedFilter[] => [
  {
    id: "sf1",
    name: "Big charges",
    query: { minCents: 10_000, direction: "out", reviewed: false },
  },
];
export const demoInsights = (): Insight[] => insights;
