import type { Account, Cents, IsoDate, Snapshot } from "../domain.ts";

export const NEW_HAND_ACCOUNTS = ["cash", "other"] as const;
export type NewHandAccount = (typeof NEW_HAND_ACCOUNTS)[number];
export const newHandName = (type: NewHandAccount) => (type === "cash" ? "Cash" : "Other");

export interface HandEntry {
  accountId: string | null;
  newAccount: NewHandAccount | null;
  date: IsoDate;
  cents: Cents;
  income: boolean;
  merchant: string;
  categoryId: string | null;
}

export const handAccountChoices = (accounts: Account[]) => {
  const open = accounts.filter((a) => a.openedOn && !a.closedOn && !a.hidden);
  const names = new Set(accounts.map((a) => (a.userName ?? a.name).toLowerCase()));
  return {
    open,
    fresh: NEW_HAND_ACCOUNTS.filter((t) => !names.has(newHandName(t).toLowerCase())),
  };
};

export const handEntryBody = (entry: HandEntry) => ({
  ...(entry.newAccount
    ? { new_account: entry.newAccount }
    : { account_id: entry.accountId as string }),
  date: entry.date,
  amount_cents: entry.income ? entry.cents : -entry.cents,
  merchant: entry.merchant.trim(),
  ...(entry.categoryId ? { category_id: entry.categoryId } : {}),
});

export const withHandEntry = (
  snapshot: Snapshot,
  entry: HandEntry,
  ids: { row: string; account: string },
): Snapshot => {
  const { amount_cents: amountCents, merchant } = handEntryBody(entry);
  const accountId = entry.newAccount ? ids.account : (entry.accountId as string);
  const made: Account[] = entry.newAccount
    ? [
        {
          id: accountId,
          source: "manual",
          externalId: accountId,
          name: newHandName(entry.newAccount),
          institution: "Manual",
          type: entry.newAccount,
          subtype: entry.newAccount,
          balanceCents: 0,
          updatedAt: `${snapshot.asOf}T00:00:00Z`,
          openedOn: snapshot.asOf,
        },
      ]
    : [];
  return {
    ...snapshot,
    accounts: [...snapshot.accounts, ...made].map((a) =>
      a.id === accountId ? { ...a, balanceCents: a.balanceCents + amountCents } : a,
    ),
    transactions: [
      {
        id: ids.row,
        accountId,
        date: entry.date,
        amountCents,
        merchant,
        rawDescription: merchant,
        categoryId: entry.categoryId,
        ...(entry.categoryId ? { categoryFromUser: true } : {}),
        notes: "",
        pending: false,
        reviewed: entry.categoryId !== null,
      },
      ...snapshot.transactions,
    ],
  };
};
