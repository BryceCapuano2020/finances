import type { Cents, SplitLine, Transaction } from "../domain.ts";

export const MAX_SPLIT_LINES = 20;

export interface DraftLine {
  categoryId: string | null;
  amountCents?: Cents;
}

export type Settled =
  | { ok: true; lines: SplitLine[] }
  | { ok: false; differenceCents: Cents | null };

export const settleLines = (amountCents: Cents, drafts: DraftLine[]): Settled => {
  const head = drafts.slice(0, -1);
  const last = drafts.at(-1);
  if (!last || head.some((d) => d.amountCents === undefined))
    return { ok: false, differenceCents: null };
  const lines = head.map((d) => ({ categoryId: d.categoryId, amountCents: d.amountCents ?? 0 }));
  const rest = amountCents - lines.reduce((sum, l) => sum + l.amountCents, 0);
  if (last.amountCents !== undefined && last.amountCents !== rest)
    return { ok: false, differenceCents: last.amountCents - rest };
  return { ok: true, lines: [...lines, { categoryId: last.categoryId, amountCents: rest }] };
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
