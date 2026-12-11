export const accountsResponse = {
  item: {
    item_id: "item-1",
    institution_id: "ins_test",
    institution_name: "Test Bank",
    error: null,
  },
  request_id: "req-1",
  accounts: [
    {
      account_id: "acc_chk",
      name: "Everyday",
      type: "depository",
      subtype: "checking",
      balances: {
        available: 1200,
        current: 1234.56,
        limit: null,
        iso_currency_code: "USD",
        unofficial_currency_code: null,
      },
    },
    {
      account_id: "acc_sav",
      name: "Rainy Day",
      type: "depository",
      subtype: "savings",
      balances: { current: 500, available: 500 },
    },
    {
      account_id: "acc_card",
      name: "Card",
      type: "credit",
      subtype: "credit card",
      balances: { current: 321.1, available: 678.9 },
    },
    {
      account_id: "acc_loan",
      name: "Car Loan",
      type: "loan",
      subtype: "auto",
      balances: { current: 5000, available: null },
    },
    {
      account_id: "acc_brk",
      name: "Taxable",
      type: "investment",
      subtype: "brokerage",
      balances: { current: 2000.25, available: null },
    },
    {
      account_id: "acc_misc",
      name: "Odd",
      type: "other",
      balances: { current: null, available: null },
    },
  ],
};

export const transactionPages = [
  {
    added: [
      {
        transaction_id: "tx1",
        account_id: "acc_chk",
        amount: 12.34,
        date: "2030-11-02",
        name: "TEST CAFE 123",
        merchant_name: "Test Cafe",
        pending: false,
        logo_url: "https://logos.example.test/cafe.png",
        counterparties: [
          {
            name: "Test Cafe Co",
            type: "merchant",
            entity_id: "ent_1",
            logo_url: "https://logos.example.test/cafe.png",
            website: null,
            confidence_level: "VERY_HIGH",
          },
        ],
        personal_finance_category: {
          primary: "FOOD_AND_DRINK",
          detailed: "FOOD_AND_DRINK_COFFEE",
          confidence_level: "VERY_HIGH",
        },
      },
      {
        transaction_id: "tx2",
        account_id: "acc_chk",
        amount: -2000,
        date: "2030-11-03",
        name: "TEST EMPLOYER PAY",
        merchant_name: null,
        pending: true,
        personal_finance_category: null,
      },
    ],
    modified: [],
    removed: [],
    next_cursor: "cursor-1",
    has_more: true,
  },
  {
    added: [],
    modified: [
      {
        transaction_id: "tx3",
        account_id: "acc_card",
        amount: 0.1,
        date: "2030-11-04",
        name: "Odd Shop",
        pending: false,
        pending_transaction_id: "tx_pending",
      },
    ],
    removed: [
      { transaction_id: "tx_gone", account_id: "acc_chk" },
      { transaction_id: "tx_pending", account_id: "acc_chk" },
    ],
    next_cursor: "cursor-2",
    has_more: false,
  },
];

export const recurringResponse = {
  updated_datetime: "2030-11-10T00:00:00Z",
  request_id: "req-2",
  inflow_streams: [
    {
      stream_id: "s_in",
      account_id: "acc_chk",
      description: "TEST EMPLOYER PAY",
      merchant_name: "Test Employer",
      frequency: "BIWEEKLY",
      average_amount: { amount: -2000 },
      last_date: "2030-11-03",
      predicted_next_date: "2030-11-17",
      is_active: true,
    },
  ],
  outflow_streams: [
    {
      stream_id: "s_out",
      account_id: "acc_chk",
      description: "Test Stream",
      frequency: "MONTHLY",
      average_amount: { amount: 9.99 },
      last_date: "2030-11-01",
      predicted_next_date: "2030-12-01",
      is_active: true,
    },
    {
      stream_id: "s_unknown",
      account_id: "acc_chk",
      description: "Mystery",
      frequency: "UNKNOWN",
      average_amount: { amount: 1 },
      is_active: true,
    },
    {
      stream_id: "s_dead",
      account_id: "acc_chk",
      description: "Old",
      frequency: "WEEKLY",
      average_amount: { amount: 1 },
      is_active: false,
    },
  ],
};

export const holdingsResponse = {
  holdings: [
    {
      account_id: "acc_brk",
      security_id: "sec1",
      quantity: 2,
      institution_value: 100.5,
      cost_basis: 90,
    },
    {
      account_id: "acc_brk",
      security_id: "sec1b",
      quantity: 1,
      institution_value: 50,
      cost_basis: null,
    },
    {
      account_id: "acc_brk",
      security_id: "sec2",
      quantity: 3,
      institution_value: 30,
      cost_basis: 25.5,
    },
  ],
  securities: [
    { security_id: "sec1", ticker_symbol: "TST", name: "Test Fund" },
    { security_id: "sec1b", ticker_symbol: "TST", name: "Test Fund" },
    { security_id: "sec2", ticker_symbol: null, name: "Bond Thing" },
  ],
};
