import { DEMO_TODAY, demoSnapshot, periodOf } from "@finances/core";

export const PINNED_NOW = "2026-12-11T03:00:00Z";

export const inputs: Record<string, () => object> = {
  version: () => ({}),
  today: () => ({ timeZone: "America/Los_Angeles" }),
  demo: () => ({}),
};

export const viewInputs = (): Record<string, object> => {
  const snapshot = demoSnapshot();
  const period = periodOf("month", DEMO_TODAY);
  return {
    account: { id: snapshot.accounts[0]?.id, demo: true },
    accounts: {},
    amount: { text: "12.50" },
    bill: {
      id: snapshot.schedule?.find((e) => e.kind === "bill")?.id,
      month: DEMO_TODAY.slice(0, 7),
    },
    budget: { month: DEMO_TODAY.slice(0, 7) },
    budgetSuggest: { month: DEMO_TODAY.slice(0, 7) },
    schedule: {},
    scheduleDraft: {},
    categories: {},
    cashFlow: {
      period,
      projected: true,
      all: true,
      compare: true,
      selected: "fromSavings",
      width: 358,
    },
    merchantPage: { id: snapshot.transactions[0]?.merchant },
    categoryPage: { id: snapshot.categories[0]?.id },
    categoryDraft: { draft: snapshot.categories[0] },
    objectHistory: { kind: "category", id: snapshot.categories[0]?.id },
    firstRow: { page: "review" },
    overview: { period },
    periodLimits: {},
    review: {},
    reviewCount: {},
    categoryChoices: {},
    tagChoices: {},
    rule: { id: snapshot.rules[0]?.id },
    rules: {},
    savedFilters: { query: { direction: "out" } },
    splitDraft: { id: snapshot.transactions[0]?.id },
    transaction: { id: snapshot.transactions[0]?.id },
    transactions: { limit: 60 },
    wealth: { demo: true },
  };
};
