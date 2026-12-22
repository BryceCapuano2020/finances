import { accountMask } from "../accounts/name.ts";
import type { Account } from "../domain.ts";
import { sharedWords, words } from "../sync/words.ts";

const sameNumberOrName = (a: Account, b: Account): boolean => {
  const [from, to] = [accountMask(a), accountMask(b)];
  if (from && to) return from === to && sharedWords(words(a.institution), words(b.institution)) > 0;
  const name = (x: Account) => (x.sourceName ?? x.name).toLowerCase();
  return a.institution.toLowerCase() === b.institution.toLowerCase() && name(a) === name(b);
};

const takesOver = (next: Account, old: Account, closedOn: string): boolean =>
  next.id !== old.id &&
  (!next.closedOn || next.closedOn > closedOn) &&
  next.type === old.type &&
  sameNumberOrName(next, old);

export const successorAccounts = (accounts: Account[]): Set<string> =>
  new Set(
    accounts.flatMap((old) => {
      const { closedOn } = old;
      if (!closedOn) return [];
      if (old.replacedById) return [old.replacedById];
      return accounts.filter((next) => takesOver(next, old, closedOn)).map((a) => a.id);
    }),
  );

export const replacedAccounts = (accounts: Account[]): Set<string> =>
  new Set(
    accounts
      .filter((old) => {
        const { closedOn } = old;
        if (!closedOn) return false;
        return old.replacedById || accounts.some((next) => takesOver(next, old, closedOn));
      })
      .map((a) => a.id),
  );
