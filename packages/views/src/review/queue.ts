import type { Insight, ReviewItem, Transaction } from "@finances/core";
import type { MoneyFormat } from "../format.ts";
import { nextUp } from "./cursor.ts";

export const isDone = (
  item: Pick<ReviewItem, "kind"> | undefined,
  tx: Pick<Transaction, "reviewed" | "countAsSpending">,
): boolean => (item?.kind === "refund" ? tx.countAsSpending !== undefined : tx.reviewed);

export const nextEntries = <T extends { group?: string }>(
  items: T[],
  done: boolean[],
  cursor: number | null,
): { item: T; index: number; count: number }[] => {
  const entries = (cursor === null ? [] : nextUp(done, cursor)).flatMap((index) => {
    const item = items[index];
    return item ? [{ item, index }] : [];
  });
  return entries.flatMap((entry, i) => {
    const group = entry.item.group;
    if (group && entries[i - 1]?.item.group === group) return [];
    const same = group ? entries.filter((e) => e.item.group === group) : [entry];
    return [{ ...entry, count: same.length }];
  });
};

const INSIGHT_FIGURES = 2;

export const insightRow = (money: MoneyFormat, insight: Insight) => ({
  key: insight.key,
  label: insight.label ?? insight.title,
  link: insight.link ?? "/spending",
  figures: insight.figures.slice(0, INSIGHT_FIGURES).map((f) => ({
    label: f.label,
    value: f.cents !== undefined ? money.formatDollars(f.cents) : (f.value ?? ""),
  })),
});
