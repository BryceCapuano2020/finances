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
    accent: {},
    account: { id: snapshot.accounts[0]?.id, demo: true },
    accountClose: { id: "brokerage" },
    accounts: {},
    activity: { demo: true },
    activityResult: { demo: true },
    runUndo: {
      status: 409,
      body: '{"edits":1,"droppable":false,"blockers":[{"type":"rule","id":"r1","name":"Rule Cafe","date":""}],"more":1}',
      message: "Edited after the sync",
      done: "Undid sync",
      path: "api/plaid/runs/r1/undo",
    },
    amount: { text: "12.50" },
    addEntry: { account: "new:cash" },
    agentCap: { text: "1,200" },
    agents: { demo: true },
    display: {},
    syncStatus: { demo: true },
    categoryEditor: { id: snapshot.categories[0]?.id },
    connections: { demo: true },
    duplicates: { demo: true },
    linkReview: { demo: true, itemId: "item1" },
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
    personPage: { id: "Morgan Reyes" },
    categoryPage: { id: snapshot.categories[0]?.id },
    categoryDraft: { draft: snapshot.categories[0] },
    objectHistory: { kind: "category", id: snapshot.categories[0]?.id },
    firstRow: { page: "review" },
    firstRun: { preview: "waiting" },
    overview: { period },
    periodLimits: {},
    review: {},
    reviewCount: {},
    categoryChoices: {},
    tagChoices: {},
    ruleEditor: { id: snapshot.rules[0]?.id },
    ruleList: {},
    rulePage: { id: snapshot.rules[0]?.id },
    savedFilters: { query: { direction: "out" } },
    splitDraft: { id: snapshot.transactions[0]?.id },
    transaction: { id: snapshot.transactions[0]?.id },
    transactions: { limit: 60 },
    transactionPicks: { query: { direction: "out" } },
    wealth: { demo: true },
  };
};
