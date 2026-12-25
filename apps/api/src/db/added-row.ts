import { type AddTransaction, categorize, type IsoDate, type Transaction } from "@finances/core";
import type { OverridableLedger } from "./ledger.ts";

type Named = { id?: string | undefined } & Pick<
  AddTransaction,
  "account_id" | "amount_cents" | "merchant" | "category_id" | "notes"
> & { date?: IsoDate; tag_ids?: string[] };

const ruledBy = async (
  ledger: OverridableLedger,
  today: IsoDate,
  row: Transaction,
): Promise<Pick<AddTransaction, "ruled" | "tag_ids">> => {
  const snapshot = await ledger.snapshot(today, today);
  const [after] = categorize({ ...snapshot, transactions: [row] });
  if (!after) return {};
  const { categoryId, merchant, tagIds, countAsSpending } = after;
  return {
    ruled: {
      category_id: categoryId,
      merchant,
      ...(countAsSpending === undefined ? {} : { count_as_spending: countAsSpending }),
    },
    ...(tagIds?.length ? { tag_ids: tagIds } : {}),
  };
};

export const addedRow = async (
  ledger: OverridableLedger,
  today: IsoDate,
  {
    id = `hand:${crypto.randomUUID()}`,
    date = today,
    category_id,
    notes,
    tag_ids = [],
    ...named
  }: Named,
): Promise<AddTransaction> => {
  const merchant = named.merchant.trim();
  const ruled = category_id
    ? {}
    : await ruledBy(ledger, today, {
        id,
        accountId: named.account_id,
        date,
        amountCents: named.amount_cents,
        merchant,
        rawDescription: merchant,
        categoryId: null,
        notes: notes ?? "",
        pending: false,
        reviewed: false,
      });
  const tags = [...new Set([...tag_ids, ...(ruled.tag_ids ?? [])])];
  return {
    ...named,
    id,
    date,
    today,
    ...(category_id ? { category_id } : {}),
    ...(notes ? { notes } : {}),
    ...(ruled.ruled ? { ruled: ruled.ruled } : {}),
    ...(tags.length ? { tag_ids: tags } : {}),
  };
};
