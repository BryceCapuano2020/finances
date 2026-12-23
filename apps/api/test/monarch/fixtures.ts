export const accountsResult = {
  accounts: [
    { id: "a1", name: "Everyday", type: "Checking", balance: 1234.56, institution: "Test Bank" },
    { id: "a2", name: "Rainy Day", type: "Savings", balance: 500, institution: "Test Bank" },
    { id: "a3", name: "Card", type: "Credit Card", balance: -1234.56, institution: "Test Card Co" },
    {
      id: "a4",
      name: "Taxable",
      type: "Brokerage (Taxable)",
      balance: 100.1,
      institution: "Test Broker",
    },
    { id: "a5", name: "Retire", type: "Individual Retirement Account (IRA)", balance: 10 },
    { id: "a6", name: "Mortgage", type: "Mortgage", balance: -2000 },
    { id: "a7", name: "Coins", type: "Collectible", balance: 3 },
  ],
  finicity_excluded: {},
};

export const categoriesResult = {
  category_groups: [
    {
      id: "g1",
      name: "Housing",
      type: "expense",
      categories: [
        {
          id: "c1",
          name: "Rent",
          icon: "H",
          budget_variability: "fixed",
          has_rollover: false,
          is_disabled: false,
        },
        {
          id: "c2",
          name: "Repairs",
          icon: "R",
          budget_variability: null,
          has_rollover: true,
          is_disabled: true,
        },
      ],
    },
    {
      id: "g2",
      name: "Pay",
      type: "income",
      categories: [{ id: "c3", name: "Paycheck", icon: "P", budget_variability: "non_monthly" }],
    },
  ],
};

export const transactionsResult = {
  transactions: [
    {
      id: "t1",
      date: "2030-11-02",
      amount: -12.34,
      merchant: "Test Cafe",
      account_id: "a1",
      category_id: "c1",
      pending: false,
      needs_review: true,
    },
    {
      id: "t2",
      date: "2030-11-03",
      amount: 2000,
      merchant: { name: "Test Employer" },
      account: { id: "a1" },
      category: { id: "c3" },
      pending: true,
      original_statement: "TEST EMPLOYER PAY",
      notes: "pay",
    },
    { id: "t3", date: "2030-11-04", amount: -1, merchant_name: "Nowhere", account_id: "zz" },
    {
      id: "t4",
      date: "2030-11-05",
      amount: -0.1,
      merchant: "Odd",
      account_id: "a2",
      category_id: "nope",
    },
  ],
  next_offset: null,
};

export const budgetResult = {
  data: [
    { category: "Rent", month: "2030-11-01", budget_amount: 1500, rollover_amount: 10.5 },
    { category: "rent", month: "2030-12-01", budget_amount: 1500 },
    { category: "Unknown", month: "2030-11-01", budget_amount: 5 },
  ],
};

export const recurringResult = {
  upcoming: {
    recurring_transaction_streams: [
      {
        stream_id: "s1",
        merchant: "Test Stream",
        frequency: "monthly",
        amount: -9.99,
        account: "Everyday",
        category: "Rent",
        last_paid_date: "2030-11-01",
        next_forecasted_date: "2030-12-01",
      },
      { stream_id: "s2", merchant: "Odd", frequency: "fortnightly-ish", amount: -1 },
    ],
  },
  other: {
    recurring_transaction_streams: [{ stream_id: "s1", merchant: "Dup", frequency: "weekly" }],
  },
};

export const goalsResult = {
  goals: [{ id: "gl1", name: "Trip", current_amount: 100.25, target_amount: 1000 }],
};

export const rulesResult = {
  rules: [
    {
      id: "r1",
      criteria: {
        merchant_name_criteria: [{ value: "Test Cafe", operator: "contains" }],
        original_statement_criteria: [{ value: "CAFE", operator: "contains" }],
        amount: { operator: "between", value_range: [1, 20.5] },
        account_ids: ["a1"],
      },
      actions: {
        set_category_id: "c1",
        set_merchant_name: "Cafe",
        add_tag_names: ["fun"],
        link_goal_id: "gl1",
      },
    },
    { id: "r2", criteria: { amount: { operator: "gt", value: 5 } }, actions: {} },
  ],
};

export const wrapResult = (value: unknown) => ({ result: JSON.stringify(value) });

export const netWorthResult = {
  snapshots: [
    { date: "2030-12-02", net_worth: 800.5, assets_balance: 1000.25, liabilities_balance: -199.75 },
    {
      date: "2030-12-09",
      net_worth: 1000.5,
      assets_balance: 1200.25,
      liabilities_balance: -199.75,
    },
    { net_worth: 1 },
  ],
  total_snapshots: 2,
};
