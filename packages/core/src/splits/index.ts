import type { Cents, SplitLine, Transaction } from "../domain.ts";

export const MAX_SPLIT_LINES = 20;

export interface DraftLine {
  categoryId: string | null;
  amountCents?: Cents;
}

export type Settled =
  | { ok: true; lines: SplitLine[] }
  | { ok: false; differenceCents: Cents | null };

const fits = (amountCents: Cents, lines: SplitLine[]) =>
  lines.every((l) => l.amountCents !== 0 && Math.sign(l.amountCents) === Math.sign(amountCents));

export const settleLines = (amountCents: Cents, drafts: DraftLine[]): Settled => {
  const head = drafts.slice(0, -1);
  const last = drafts.at(-1);
  if (!last || head.some((d) => d.amountCents === undefined))
    return { ok: false, differenceCents: null };
  const lines = head.map((d) => ({ categoryId: d.categoryId, amountCents: d.amountCents ?? 0 }));
  const given = lines.reduce((sum, l) => sum + l.amountCents, 0);
  const rest = amountCents - given;
  if (last.amountCents !== undefined && last.amountCents !== rest)
    return { ok: false, differenceCents: last.amountCents - rest };
  const all = [...lines, { categoryId: last.categoryId, amountCents: rest }];
  if (!fits(amountCents, all)) return { ok: false, differenceCents: given - amountCents };
  return { ok: true, lines: all };
};

export const rescaleLines = (
  oldCents: Cents,
  newCents: Cents,
  lines: SplitLine[],
): SplitLine[] | null => {
  if (oldCents === 0 || Math.sign(oldCents) !== Math.sign(newCents)) return null;
  const scaled = lines.map((l) => ({
    ...l,
    amountCents:
      Math.sign(newCents) *
      Math.round((Math.abs(l.amountCents) * Math.abs(newCents)) / Math.abs(oldCents)),
  }));
  const largest = scaled.reduce(
    (best, l, i) => (Math.abs(l.amountCents) > Math.abs(scaled[best]?.amountCents ?? 0) ? i : best),
    0,
  );
  const remainder = newCents - scaled.reduce((sum, l) => sum + l.amountCents, 0);
  const target = scaled[largest];
  if (!target) return null;
  target.amountCents += remainder;
  return fits(newCents, scaled) ? scaled : null;
};

export interface DraftRow {
  categoryId: string | null;
  cents: Cents | null;
}

export const withSignOf = (amountCents: Cents, cents: Cents): Cents =>
  (amountCents > 0 ? 1 : -1) * cents;

export const settleDraftRows = (amountCents: Cents, rows: DraftRow[]) => {
  const head = rows.slice(0, -1);
  const lastCents = Math.abs(amountCents) - head.reduce((sum, r) => sum + (r.cents ?? 0), 0);
  const valid = head.every((r) => r.cents !== null && r.cents > 0) && lastCents > 0;
  const cents = [...head.map((r) => r.cents ?? 0), lastCents];
  return {
    lastCents,
    overCents: Math.max(0, -lastCents),
    lines: valid
      ? rows.map((r, i) => ({
          categoryId: r.categoryId,
          amountCents: withSignOf(amountCents, cents[i] ?? 0),
        }))
      : null,
  };
};

export const evenSplit = (amountCents: Cents, count: number): Cents[] => {
  const share = Math.trunc(amountCents / count);
  return Array.from({ length: count }, (_, i) =>
    i === count - 1 ? amountCents - share * (count - 1) : share,
  );
};

export const expandSplits = (transactions: Transaction[]): Transaction[] =>
  transactions.flatMap((t) => {
    const { splits, ...row } = t;
    if (!splits || splits.length < 2) return [t];
    const settled = settleLines(
      t.amountCents,
      splits.map((s, i) => (i === splits.length - 1 ? { categoryId: s.categoryId } : s)),
    );
    const lines = settled.ok ? settled.lines : splits;
    return lines.map((line, i) => ({
      ...row,
      id: `${t.id}#${i}`,
      splitOf: t.id,
      categoryId: line.categoryId,
      amountCents: line.amountCents,
    }));
  });

export const parentId = (id: string): string => id.replace(/#\d+$/, "");

export const isSplit = ({ splits }: Pick<Transaction, "splits">) => (splits?.length ?? 0) > 0;

export const movedCopy = (total: number, skipped: number) =>
  skipped
    ? `Moved ${total - skipped}, skipped ${skipped} split transaction${skipped === 1 ? "" : "s"}`
    : `Moved ${total}`;
