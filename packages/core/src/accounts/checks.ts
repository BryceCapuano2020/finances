import type { Account } from "../domain.ts";

/** What the sync pill, Accounts and the assistant read from a bank connection. */
export interface ConnectionCheck {
  institutionName: string;
  error: string | null;
  lastSyncedAt: string | null;
}

export const latestCheckAt = (items: readonly ConnectionCheck[]): string | null =>
  items.reduce<string | null>(
    (latest, i) =>
      i.lastSyncedAt && (!latest || i.lastSyncedAt > latest) ? i.lastSyncedAt : latest,
    null,
  );

export const itemFor = <T extends ConnectionCheck>(
  account: Account,
  items: readonly T[],
): T | undefined =>
  account.source === "plaid"
    ? items.find((i) => i.institutionName === account.institution)
    : undefined;

// A bank outage is not the owner's to fix, so only other item errors count.
const ownersToFix = (item: ConnectionCheck): boolean =>
  Boolean(item.error) && item.error !== "INSTITUTION_DOWN";

export const needsSignIn = (account: Account, items: readonly ConnectionCheck[]): boolean => {
  const item = itemFor(account, items);
  return item !== undefined && ownersToFix(item);
};

export const banksToReconnect = (items: readonly ConnectionCheck[]): string[] =>
  items.filter(ownersToFix).map((i) => i.institutionName);

/** The account's own last check, without its connection. */
export const ownCheckAt = (account: Account): string =>
  account.bankLastReportedOn ?? account.updatedAt;

export const accountCheckAt = (account: Account, items: readonly ConnectionCheck[]): string =>
  account.bankLastReportedOn ??
  // A sync that gave no balance checked nothing about it.
  (account.balanceMissing ? undefined : itemFor(account, items)?.lastSyncedAt) ??
  account.updatedAt;
