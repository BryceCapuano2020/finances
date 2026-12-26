import { CORRECTION_CATEGORY, CORRECTION_NAME } from "../commands/correct-balance.ts";
import type { Account, Category, Cents, IsoDate, Snapshot } from "../domain.ts";

export const NEW_HAND_ACCOUNTS = ["cash", "other"] as const;
export type NewHandAccount = (typeof NEW_HAND_ACCOUNTS)[number];
export const newHandName = (type: NewHandAccount) => (type === "cash" ? "Cash" : "Other");

export interface HandEntry {
  id: string;
  accountId: string | null;
  newAccount: NewHandAccount | null;
  nowCents: Cents;
  date: IsoDate;
  cents: Cents;
  income: boolean;
  merchant: string;
  categoryId: string | null;
}

export interface HandChoice {
  accountId: string | null;
  newAccount: NewHandAccount | null;
  name: string;
}

export const handAccountChoices = (accounts: Account[]): HandChoice[] => {
  const hand = accounts.filter((a) => a.openedOn && !a.closedOn && !a.hidden);
  // The name as typed, so two names never clean down to one. Only a repeat carries a number.
  const open = hand.map((a) => ({
    accountId: a.id,
    newAccount: null,
    name: a.userName ?? (a.mask ? `${a.name} ${a.mask}` : a.name),
  }));
  const names = new Set(hand.map((a) => (a.userName ?? a.name).toLowerCase()));
  const fresh = NEW_HAND_ACCOUNTS.map((t) => ({
    accountId: null,
    newAccount: t,
    name: newHandName(t),
  })).filter((c) => !names.has(c.name.toLowerCase()));
  return [...open, ...fresh];
};

export const handBalanceLabel = (type: NewHandAccount, income: boolean) =>
  `${type === "cash" ? "Cash" : "Balance"} ${income ? "now" : "left"}`;

export const handEntryMissing = (entry: { cents: Cents; merchant: string; chosen: boolean }) => {
  if (!entry.cents) return "Enter an amount";
  if (!entry.merchant.trim()) return "Enter a merchant";
  return entry.chosen ? null : "Choose an account";
};

export const handEntryBody = (entry: HandEntry) => ({
  id: entry.id,
  ...(entry.newAccount
    ? { new_account: entry.newAccount, balance_now_cents: entry.nowCents }
    : { account_id: entry.accountId as string }),
  date: entry.date,
  amount_cents: entry.income ? entry.cents : -entry.cents,
  merchant: entry.merchant.trim(),
  ...(entry.categoryId ? { category_id: entry.categoryId } : {}),
});

export const withHandEntry = (
  snapshot: Snapshot,
  entry: HandEntry,
  ids: { account: string },
): Snapshot => {
  if (snapshot.transactions.some((t) => t.id === entry.id)) return snapshot;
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
          balanceCents: entry.nowCents - amountCents,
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
        id: entry.id,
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

export const withoutHandEntry = (
  snapshot: Snapshot,
  ids: { row: string; account: string },
): Snapshot => {
  const row = snapshot.transactions.find((t) => t.id === ids.row);
  if (!row) return snapshot;
  return {
    ...snapshot,
    accounts: snapshot.accounts
      .filter((a) => a.id !== ids.account)
      .map((a) =>
        a.id === row.accountId ? { ...a, balanceCents: a.balanceCents - row.amountCents } : a,
      ),
    transactions: snapshot.transactions.filter((t) => t.id !== ids.row),
  };
};

const owed = new Set<Account["type"]>(["credit", "loan"]);

export const balanceDifference = (account: Account, target: Cents): Cents =>
  (owed.has(account.type) ? -Math.abs(target) : target) - account.balanceCents;

export const withCorrection = (
  snapshot: Snapshot,
  accountId: string,
  target: Cents,
  id: string,
): Snapshot => {
  const account = snapshot.accounts.find((a) => a.id === accountId);
  const difference = account ? balanceDifference(account, target) : 0;
  if (!difference) return snapshot;
  const held = snapshot.categories.some((c) => c.id === CORRECTION_CATEGORY);
  const category: Category = {
    id: CORRECTION_CATEGORY,
    name: CORRECTION_NAME,
    group: "Transfers",
    kind: "transfer",
    variability: null,
    rollover: false,
    emoji: "",
    disabled: false,
  };
  return {
    ...snapshot,
    categories: held ? snapshot.categories : [...snapshot.categories, category],
    accounts: snapshot.accounts.map((a) =>
      a.id === accountId ? { ...a, balanceCents: a.balanceCents + difference } : a,
    ),
    transactions: [
      {
        id,
        accountId,
        date: snapshot.asOf,
        amountCents: difference,
        merchant: CORRECTION_NAME,
        rawDescription: CORRECTION_NAME,
        categoryId: CORRECTION_CATEGORY,
        categoryFromUser: true,
        notes: "",
        pending: false,
        reviewed: true,
      },
      ...snapshot.transactions,
    ],
  };
};
