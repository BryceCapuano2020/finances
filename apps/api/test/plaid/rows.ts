import type { PlaidTransaction } from "../../src/sources/plaid/map.ts";

export const plaidTx = (id: string, over: Partial<PlaidTransaction> = {}): PlaidTransaction => ({
  transaction_id: id,
  account_id: "acc_chk",
  amount: 12.5,
  date: "2030-11-02",
  name: "Corner Grocer",
  merchant_name: "Corner Grocer",
  pending: false,
  ...over,
});

export const richTx = (id: string, over: Partial<PlaidTransaction> = {}): PlaidTransaction => ({
  ...plaidTx(id),
  authorized_date: "2030-11-01",
  authorized_datetime: "2030-11-01T09:15:00Z",
  datetime: "2030-11-02T03:00:00Z",
  location: { city: "Springfield", region: "XX", country: "US", lat: 12.5, lon: -45.25 },
  payment_channel: "in store",
  merchant_entity_id: "ent_grocer",
  website: "grocer.example.test",
  original_description: "CORNER GROCER #12 SPRINGFIELD XX",
  logo_url: "https://logos.example.test/grocer.png",
  counterparties: [
    {
      name: "Corner Grocer",
      type: "merchant",
      logo_url: "https://logos.example.test/cp.png",
      website: "cp.example.test",
    },
  ],
  personal_finance_category: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_GROCERIES" },
  ...over,
});
