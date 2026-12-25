export interface DbBudget {
  maxQueries: number;
  maxRowsRead: number;
  maxRowsWritten: number;
}

const budget = (maxQueries: number, maxRowsRead: number, maxRowsWritten = 0): DbBudget => ({
  maxQueries,
  maxRowsRead,
  maxRowsWritten,
});

export const ROUTE_BUDGETS: Record<string, DbBudget> = {
  "GET /api/snapshot": budget(16, 4_700),
  "GET /api/net-worth": budget(4, 2_900),
  "GET /api/account-history": budget(2, 1_450),
  "GET /api/investments/performance": budget(5, 1_500),
  "GET /api/changes": budget(3, 250),
  "GET /api/transactions": budget(2, 120),
  "GET /api/rules": budget(2, 40),
  "GET /api/accounts": budget(2, 15),
  "GET /api/insights": budget(2, 10),
  "GET /api/sync-status": budget(2, 10),
  "GET /api/tags": budget(2, 10),
  "GET /api/saved-filters": budget(2, 10),
  "GET /api/budget-settings": budget(2, 10),
  "GET /api/recurring/decisions": budget(2, 10),
  "GET /api/preferences": budget(2, 10),
  "GET /api/connections": budget(3, 10),
  "GET /api/plaid/items": budget(3, 10),
  "PATCH /api/transactions/:id": budget(12, 10, 6),
  "PATCH /api/transactions": budget(11, 20, 12),
  "POST /api/rules": budget(9, 10, 6),
  "POST /api/rules/apply": budget(15, 4_300, 600),
  "PUT /api/budget/:month/:categoryId": budget(11, 100, 6),
};
