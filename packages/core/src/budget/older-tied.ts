import { dayNumber } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { MAX_GAP_DAYS } from "../flows/pairs.ts";
import { BANK_ID_PREFIX } from "../sync/types.ts";

const TWIN_DAYS = 1;
const POST_DAYS = 4;

const transferOrImport = (a: Transaction, b: Transaction, days: number): boolean => {
  if (a.accountId !== b.accountId) return a.amountCents === -b.amountCents;
  const sources = a.id.startsWith(BANK_ID_PREFIX) !== b.id.startsWith(BANK_ID_PREFIX);
  return a.amountCents === b.amountCents && sources && days <= POST_DAYS;
};

// A split or a payback changes the amount a pending row is matched on, so amounts say nothing here.
const pendingTwin = (a: Transaction, b: Transaction): boolean => a.pending || b.pending;

const grouped = <K>(rows: Transaction[], key: (t: Transaction) => K): Transaction[][] => {
  const groups = new Map<K, Transaction[]>();
  for (const t of rows) {
    const group = groups.get(key(t));
    if (group) group.push(t);
    else groups.set(key(t), [t]);
  }
  return [...groups.values()];
};

/**
 * The loaded rows that a match or link connects to an older row. An edit of one can change what the
 * full history counts in a way the loaded year cannot work out.
 */
export const tiedAcross = (full: Snapshot, before: IsoDate): string[] => {
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    const up = parent.get(id);
    if (up === undefined) return id;
    const top = root(up);
    parent.set(id, top);
    return top;
  };
  const join = (a: string, b: string) => {
    if (root(a) !== root(b)) parent.set(root(a), root(b));
  };
  const linkNear = (
    group: Transaction[],
    within: number,
    match: (a: Transaction, b: Transaction, days: number) => boolean,
  ) => {
    const rows = group.map((t) => ({ t, day: dayNumber(t.date) })).sort((a, b) => a.day - b.day);
    rows.forEach(({ t, day }, i) => {
      for (let k = i - 1; k >= 0; k--) {
        const near = rows[k] as (typeof rows)[number];
        if (day - near.day > within) break;
        if (match(t, near.t, day - near.day)) join(t.id, near.t.id);
      }
    });
  };
  for (const group of grouped(full.transactions, (t) => Math.abs(t.amountCents)))
    linkNear(group, MAX_GAP_DAYS, transferOrImport);
  for (const group of grouped(full.transactions, (t) => t.accountId))
    linkNear(group, TWIN_DAYS, pendingTwin);
  for (const l of full.paybackLinks ?? []) join(l.chargeId, l.paybackId);
  for (const p of full.transferPairs ?? []) join(p.outId, p.inId);
  const reaching = new Set(full.transactions.filter((t) => t.date < before).map((t) => root(t.id)));
  return full.transactions
    .filter((t) => t.date >= before && reaching.has(root(t.id)))
    .map((t) => t.id);
};
