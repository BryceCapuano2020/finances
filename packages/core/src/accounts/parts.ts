import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";
import { currentNetWorth } from "../networth/current.ts";

interface Part {
  on: IsoDate;
  cents: Cents;
}

const partsByWhole = (accounts: Account[]): Map<string, Part[]> => {
  const parts = new Map<string, Part[]>();
  for (const { partOf, partOn = "", partCents = 0 } of accounts)
    if (partOf) parts.set(partOf, [...(parts.get(partOf) ?? []), { on: partOn, cents: partCents }]);
  return parts;
};

const sum = (parts: Part[]): Cents => parts.reduce((total, p) => total + p.cents, 0);

const rest = (whole: Cents, taken: Cents): Cents =>
  whole >= 0 ? Math.max(0, whole - taken) : Math.min(0, whole - taken);

export const withoutParts = (accounts: Account[]): Account[] => {
  const parts = partsByWhole(accounts);
  return accounts.map((a) => {
    const taken = parts.get(a.id);
    if (!taken) return a;
    const since = taken.reduce((last, p) => (p.on > last ? p.on : last), "");
    const balanceCents = rest(a.balanceCents, sum(taken));
    return { ...a, balanceCents, rest: { ofCents: a.balanceCents, since } };
  });
};

const carved = (id: string, own: DatedBalance[], parts: Part[]): DatedBalance[] => {
  const dates = [...new Set([...own.map((b) => b.date), ...parts.map((p) => p.on)])].sort();
  return dates.flatMap((date) => {
    const latest = own.findLast((b) => b.date <= date);
    if (!latest) return [];
    const taken = sum(parts.filter((p) => p.on <= date));
    return [{ accountId: id, date, balanceCents: rest(latest.balanceCents, taken) }];
  });
};

const byDate = (a: DatedBalance, b: DatedBalance): number =>
  a.date.localeCompare(b.date) || a.accountId.localeCompare(b.accountId);

export const balancesWithoutParts = (
  accounts: Account[],
  balances: DatedBalance[],
): DatedBalance[] => {
  const parts = partsByWhole(accounts);
  if (parts.size === 0) return balances;
  const own = (id: string) => balances.filter((b) => b.accountId === id).sort(byDate);
  return [
    ...balances.filter((b) => !parts.has(b.accountId)),
    ...[...parts].flatMap(([id, taken]) => carved(id, own(id), taken)),
  ].sort(byDate);
};

export const closingWorth = (accounts: Account[], id: string) => {
  const now = currentNetWorth(accounts);
  const after = currentNetWorth(accounts.filter((a) => a.id !== id));
  return { now, after, difference: after - now };
};

export const closableByHand = (accounts: Account[], id: string): boolean =>
  accounts.some((a) => a.id === id && a.source === "monarch" && !a.closedOn) &&
  accounts.some((a) => a.partOf === id);
