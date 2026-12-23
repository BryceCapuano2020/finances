import { cleanMerchant } from "../categorize/clean-merchant.ts";
import { venmoRow } from "../review/venmo.ts";

export interface RowTitle {
  title: string;
  memo: string | null;
  venmo: boolean;
}

/** The name a list shows for a row, which search matches too. */
export const rowTitle = (
  tx: { merchant: string; rawDescription: string; notes?: string },
  institution = "",
): RowTitle => {
  const row = venmoRow(tx, institution);
  return row
    ? { title: row.person, memo: row.memo, venmo: true }
    : { title: cleanMerchant(tx.merchant), memo: null, venmo: false };
};
