import {
  addDays,
  type DuplicateRow,
  type Duplicates,
  demoSnapshot,
  findDuplicatePairs,
  type Transaction,
} from "@finances/core";

const bankRow = (t: Transaction): DuplicateRow => ({
  id: `plaid:${t.id}`,
  account_id: t.accountId,
  date: t.date,
  amount_cents: t.amountCents,
  merchant: t.merchant,
  raw_description: t.rawDescription,
  pending: false,
  hand_category: false,
  hand_category_id: null,
  excluded: false,
  renamed: false,
  redated: false,
  split: false,
  notes: false,
  tags: false,
  reviewed: false,
  payback: false,
  transfer: false,
});

const COPIES: { of: string; copy?: string; days?: number; merchant?: string; edits?: object }[] = [
  { of: "t-dinner", days: 1, merchant: "Harbor Ramen", edits: { notes: true, tags: true } },
  { of: "t543", edits: { hand_category: true, hand_category_id: "groceries" } },
  { of: "t542" },
  { of: "t545", merchant: "Pine St Hdwe", edits: { excluded: true } },
  { of: "t541", edits: { split: true } },
  { of: "t540" },
  { of: "t540", copy: "t540-again" },
];

export const demoDuplicates = (): Duplicates => {
  const byId = new Map(demoSnapshot().transactions.map((t) => [t.id, t]));
  const banks = new Map<string, DuplicateRow>();
  const imported = COPIES.flatMap(({ of, copy = of, days = 0, merchant, edits }) => {
    const source = byId.get(of);
    if (!source) return [];
    const bank = bankRow(source);
    banks.set(bank.id, bank);
    return [
      {
        ...bank,
        id: `monarch:${copy}`,
        date: addDays(bank.date, days),
        merchant: merchant ?? bank.merchant,
        ...edits,
      },
    ];
  });
  return findDuplicatePairs([...banks.values(), ...imported], []);
};
