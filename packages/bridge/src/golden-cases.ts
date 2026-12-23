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
    account: { id: snapshot.accounts[0]?.id },
    accounts: {},
    activity: { demo: true },
    activityResult: { demo: true },
    amount: { text: "12.50" },
    budget: { period },
    agentCap: { text: "1,200" },
    agents: { demo: true },
    display: {},
    syncStatus: { demo: true },
    categories: {},
    category: { id: snapshot.categories[0]?.id },
    categoryEditor: { id: snapshot.categories[0]?.id },
    connections: { demo: true },
    duplicates: { demo: true },
    linkReview: { demo: true, itemId: "item1" },
    firstRow: { page: "review" },
    overview: { period },
    periodLimits: {},
    review: {},
    reviewCount: {},
    categoryChoices: {},
    tagChoices: {},
    ruleEditor: { id: snapshot.rules[0]?.id },
    ruleList: {},
    savedFilters: { query: { direction: "out" } },
    splitDraft: { id: snapshot.transactions[0]?.id },
    transaction: { id: snapshot.transactions[0]?.id },
    transactions: { limit: 60 },
    wealth: {},
  };
};
