import type { Account } from "@finances/core";
import type { PlaidItem } from "./plaid.ts";

export const latestCheckAt = (items: PlaidItem[]): string | null =>
  items.reduce<string | null>(
    (latest, i) =>
      i.lastSyncedAt && (!latest || i.lastSyncedAt > latest) ? i.lastSyncedAt : latest,
    null,
  );

export const itemFor = (account: Account, items: PlaidItem[]): PlaidItem | undefined =>
  account.source === "plaid"
    ? items.find((i) => i.institutionName === account.institution)
    : undefined;

export const needsSignIn = (account: Account, items: PlaidItem[]): boolean =>
  Boolean(itemFor(account, items)?.error);

export const accountCheckAt = (account: Account, items: PlaidItem[]): string =>
  itemFor(account, items)?.lastSyncedAt ?? account.updatedAt;
