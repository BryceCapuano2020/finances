import {
  headlineFigures,
  type Insight,
  type ReviewItem,
  reviewQueue,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { type Params, type Prepared, prepare, type View } from "../context.ts";
import { longDay } from "../dates.ts";
import { initials } from "../initials.ts";
import { inTone, titles } from "../row.ts";
import { paidBackCents, patchFor } from "./actions.ts";
import { nextCursor } from "./cursor.ts";
import { pickerOrder } from "./order.ts";
import { insightRow, isDone, nextEntries } from "./queue.ts";
import { returned, withReturned } from "./returned.ts";

type Visit = Omit<ReviewItem, "transaction"> & { id: string };

const ACTIONS = [
  { type: "confirm", label: "Confirm" },
  { type: "rule", label: "Rule" },
  { type: "exclude", label: "Exclude" },
] as const;

const queueFor = (snapshot: Snapshot, visit: unknown) => {
  const fresh = reviewQueue(snapshot);
  if (!Array.isArray(visit)) return { fresh, items: fresh };
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const kept = (visit as Visit[]).flatMap(({ id, ...item }) => {
    const transaction = byId.get(id);
    return transaction ? [{ ...item, transaction }] : [];
  });
  return { fresh, items: withReturned(kept, returned(kept, fresh)) };
};

const indexIn = (value: unknown, length: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length
    ? value
    : null;

const shifted = (value: unknown, visit: unknown, items: ReviewItem[]): unknown => {
  if (typeof value !== "number" || !Array.isArray(visit)) return value;
  const stays = new Set(items.map((i) => i.transaction.id));
  const kept = (visit as Visit[]).slice(0, value).filter((v) => stays.has(v.id)).length;
  return Math.min(kept, items.length - 1);
};

const cursorFor = (params: Params, items: ReviewItem[], done: boolean[]): number | null => {
  const after = shifted(params.after, params.visit, items);
  if (typeof after === "number") return nextCursor(done, after);
  return indexIn(shifted(params.cursor, params.visit, items), done.length) ?? nextCursor(done, -1);
};

const parts = ({ snapshot, accounts, money }: Prepared) => {
  const title = titles(accounts);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const categoryOf = (tx: Transaction) => categories.get(tx.categoryId ?? "");
  const face = (tx: Transaction) => {
    const name = title(tx);
    const category = categoryOf(tx);
    return {
      ...name,
      icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
      initials: initials(name.title),
      amount: {
        text:
          tx.amountCents > 0
            ? money.formatSigned(tx.amountCents)
            : money.formatCents(Math.abs(tx.amountCents)),
        tone: inTone(tx.amountCents > 0),
      },
    };
  };
  return { title, categories, categoryOf, face };
};

const cardFor = (view: Prepared, item: ReviewItem, tx: Transaction, reviewed: boolean) => {
  const { snapshot, money } = view;
  const { title, categories, categoryOf, face } = parts(view);
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const charge = item.match ? byId.get(item.match.chargeId) : undefined;
  const paidBack = paidBackCents(tx, snapshot.paybackLinks ?? [], byId);
  const refund = item.kind === "refund";
  const suggested = item.suggestions.flatMap((id) => categories.get(id) ?? []);
  const category = categoryOf(tx);
  const extra = category && !suggested.some((c) => c.id === category.id) ? category : null;
  return {
    id: tx.id,
    kind: item.kind,
    compact: refund,
    ...face(tx),
    date: longDay(tx.date),
    account: snapshot.accounts.find((a) => a.id === tx.accountId)?.name ?? "",
    chips: [
      ...(reviewed ? ["Reviewed"] : []),
      ...(refund ? ["Refund"] : []),
      ...(paidBack !== null ? [`Paid back ${money.formatCents(paidBack)}`] : []),
    ],
    match:
      item.kind === "payback" && item.match && charge
        ? {
            chargeId: charge.id,
            paybackId: item.match.paybackId,
            title: title(charge).title,
            amount: money.formatCents(Math.abs(charge.amountCents)),
            patch: patchFor({ type: "payback" }, item, tx),
          }
        : null,
    actions: ACTIONS.filter((a) => a.type !== "rule" || !refund).map((a) => ({
      ...a,
      patch: patchFor(a, item, tx),
    })),
    picks: refund
      ? []
      : suggested.map((c, index) => ({
          categoryId: c.id,
          name: c.name,
          selected: c.id === tx.categoryId,
          patch: patchFor({ type: "pick", index }, item, tx),
        })),
    current: refund ? null : (extra?.name ?? null),
    other: refund
      ? []
      : pickerOrder(
          snapshot.categories.filter((c) => !c.disabled),
          tx.amountCents,
          item.suggestions,
        ).map((c) => ({
          categoryId: c.id,
          name: c.name,
          group: c.group,
          icon: iconFor(snapshot.categories, c.name, c.group),
        })),
  };
};

const nextFor = (
  view: Prepared,
  items: ReviewItem[],
  live: Transaction[],
  done: boolean[],
  cursor: number | null,
) => {
  const { categoryOf, face } = parts(view);
  return nextEntries(items, done, cursor).map(({ item, index, count }) => {
    const tx = live[index] ?? item.transaction;
    return {
      id: tx.id,
      index,
      count,
      ...face(tx),
      chip: item.kind === "refund" ? "Refund" : null,
      category: item.kind === "refund" ? null : (categoryOf(tx)?.name ?? null),
    };
  });
};

export const reviewCount: View = (context, params: Params = {}) => ({
  count: reviewQueue(prepare(context, params).snapshot).length,
});

export const review: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today, historyFrom, money } = view;
  const { fresh, items } = queueFor(snapshot, params.visit);
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const live = items.map((i) => byId.get(i.transaction.id) ?? i.transaction);
  const done = live.map((tx, i) => isDone(items[i], tx));
  const cursor = cursorFor(params, items, done);
  const item = cursor === null ? undefined : items[cursor];
  const tx = cursor === null ? undefined : live[cursor];
  const insights = Array.isArray(params.insights) ? (params.insights as Insight[]) : [];
  return {
    title: "Review",
    count: fresh.length > 0 ? { value: fresh.length, label: "to review" } : null,
    cursor,
    progress: done.map((isClosed, i) => (isClosed ? "done" : i === cursor ? "current" : "open")),
    canPrevious: cursor !== null && cursor > 0,
    canNext: cursor !== null && cursor < items.length - 1,
    card: item && tx ? cardFor(view, item, tx, done[cursor as number] === true) : null,
    next: nextFor(view, items, live, done, cursor),
    done:
      item && tx
        ? null
        : {
            reviewedLabel: "Reviewed",
            reviewed: done.filter(Boolean).length,
            spentLabel: "Spent",
            spent: money.formatNet(headlineFigures(snapshot, today, historyFrom).spentCents),
          },
    insights: insights.map((i) => insightRow(money, i)),
    visit: items.map(({ transaction, ...rest }): Visit => ({ ...rest, id: transaction.id })),
  };
};
