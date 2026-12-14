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
