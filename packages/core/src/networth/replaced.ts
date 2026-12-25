import { accountMask } from "../accounts/name.ts";
import type { Account, IsoDate, NetWorthPoint } from "../domain.ts";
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

export const takeovers = (accounts: Account[]): Map<string, string> =>
  new Map(
    accounts.flatMap((old): [string, string][] => {
      const { closedOn, replacedById } = old;
      if (!closedOn) return [];
      const next = replacedById ?? accounts.find((n) => takesOver(n, old, closedOn))?.id;
      return next ? [[old.id, next]] : [];
    }),
  );

export const withTakenOver = (id: string, replaced: ReadonlyMap<string, string>): string[] => [
  id,
  ...[...replaced].flatMap(([old, next]) => (next === id ? withTakenOver(old, replaced) : [])),
];

export const laterSelves = (accounts: Account[]): ((account: Account) => Set<string>) => {
  const next = new Map(accounts.map((a) => [a.id, a.replacedById]));
  return ({ replacedById }) => {
    const found = new Set<string>();
    for (let id = replacedById; id && !found.has(id); id = next.get(id)) found.add(id);
    return found;
  };
};

export const adoptionDays = (accounts: Account[], points: NetWorthPoint[]): Set<IsoDate> => {
  const seen = new Set(points.flatMap((p) => Object.keys(p.accountCents ?? {})));
  const selves = laterSelves(accounts);
  const handedOver = (old: Account) => {
    const ids = [...selves(old)];
    return points.some(
      (p) => p.date < (old.closedOn ?? "") && ids.some((id) => p.accountCents?.[id] !== undefined),
    );
  };
  return new Set(
    accounts.flatMap((a) =>
      a.source === "monarch" && a.closedOn && !seen.has(a.id) && handedOver(a) ? [a.closedOn] : [],
    ),
  );
};
