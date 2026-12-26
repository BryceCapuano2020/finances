import type { TransactionQuery } from "@finances/core";

export { filterTransactions } from "@finances/core";

const PICKS = {
  account: { only: "accountIds", except: "exceptAccountIds" },
  category: { only: "categoryIds", except: "exceptCategoryIds" },
  tag: { only: "tagIds", except: "exceptTagIds" },
  merchant: { only: "merchants", except: "exceptMerchants" },
} as const;

export type PickList = keyof typeof PICKS;
export type PickMode = "only" | "except";
export const PICK_MODES: { value: PickMode; label: string }[] = [
  { value: "only", label: "Only" },
  { value: "except", label: "Except" },
];
export const UNCATEGORIZED = { id: "", name: "Uncategorized" };

export const pickKey = (list: PickList, mode: PickMode) => PICKS[list][mode];

export const moveMode = (q: TransactionQuery, list: PickList, to: PickMode): TransactionQuery => {
  const from = pickKey(list, to === "only" ? "except" : "only");
  const { [from]: moved, ...rest } = q;
  return moved?.length && !q[pickKey(list, to)]?.length
    ? { ...rest, [pickKey(list, to)]: moved }
    : rest;
};

export const exceptLabel = (ids: string[], options: { name: string; ids: string[] }[]): string => {
  const matched = options.filter((o) => o.ids.every((id) => ids.includes(id)));
  const covered = new Set(matched.flatMap((o) => o.ids));
  const whole = ids.every((id) => covered.has(id));
  if (whole && matched.length === 1) return `Not ${matched[0]?.name}`;
  return `Not ${whole ? matched.length : ids.length}`;
};

const LISTS = [
  "accountIds",
  "categoryIds",
  "tagIds",
  "merchants",
  "exceptAccountIds",
  "exceptCategoryIds",
  "exceptTagIds",
  "exceptMerchants",
] as const;

export const isEmptyQuery = (q: TransactionQuery): boolean =>
  !q.text?.trim() &&
  LISTS.every((key) => !q[key]?.length) &&
  q.minCents === undefined &&
  q.maxCents === undefined &&
  !q.from &&
  !q.to &&
  q.reviewed === undefined &&
  q.direction === undefined;

export const queryParams = (q: TransactionQuery): URLSearchParams => {
  const p = new URLSearchParams();
  const text = q.text?.trim();
  if (text) p.set("text", text);
  for (const id of q.accountIds ?? []) p.append("accountId", id);
  for (const id of q.categoryIds ?? []) p.append("categoryId", id);
  for (const id of q.tagIds ?? []) p.append("tagId", id);
  for (const name of q.merchants ?? []) p.append("merchant", name);
  for (const id of q.exceptAccountIds ?? []) p.append("exceptAccountId", id);
  for (const id of q.exceptCategoryIds ?? []) p.append("exceptCategoryId", id);
  for (const id of q.exceptTagIds ?? []) p.append("exceptTagId", id);
  for (const name of q.exceptMerchants ?? []) p.append("exceptMerchant", name);
  if (q.minCents !== undefined) p.set("minCents", String(q.minCents));
  if (q.maxCents !== undefined) p.set("maxCents", String(q.maxCents));
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.reviewed !== undefined) p.set("reviewed", String(q.reviewed));
  if (q.direction) p.set("direction", q.direction);
  return p;
};

export const sameQuery = (a: TransactionQuery, b: TransactionQuery): boolean =>
  queryParams(a).toString() === queryParams(b).toString();

const SCALARS = [
  "text",
  "minCents",
  "maxCents",
  "from",
  "to",
  "reviewed",
  "direction",
  "unmatched",
] as const;

/** What applying a saved filter changed, so only that can be taken back. */
export interface SavedUndo {
  scalars: Partial<Record<(typeof SCALARS)[number], { before: unknown; set: unknown }>>;
  ids: Partial<Record<(typeof LISTS)[number], string[]>>;
}

/** Adds a saved filter's conditions to the query, keeps the rest, and notes what it changed. */
export const mergeQuery = (
  query: TransactionQuery,
  saved: TransactionQuery,
): { query: TransactionQuery; undo: SavedUndo } => {
  const next: Record<string, unknown> = { ...query };
  const undo: SavedUndo = { scalars: {}, ids: {} };
  for (const key of SCALARS) {
    if (saved[key] === undefined || query[key] === saved[key]) continue;
    undo.scalars[key] = { before: query[key], set: saved[key] };
    next[key] = saved[key];
  }
  for (const key of LISTS) {
    const added = (saved[key] ?? []).filter((id) => !query[key]?.includes(id));
    if (!added.length) continue;
    undo.ids[key] = added;
    next[key] = [...(query[key] ?? []), ...added];
  }
  return { query: next as TransactionQuery, undo };
};

/** Takes back only what applying the saved filter changed. */
export const undoMerge = (query: TransactionQuery, undo: SavedUndo): TransactionQuery => {
  const next: Record<string, unknown> = { ...query };
  for (const [key, change] of Object.entries(undo.scalars)) {
    if (next[key] !== change.set) continue;
    if (change.before === undefined) delete next[key];
    else next[key] = change.before;
  }
  for (const [key, added] of Object.entries(undo.ids)) {
    const ids = ((next[key] as string[] | undefined) ?? []).filter((id) => !added.includes(id));
    if (ids.length) next[key] = ids;
    else delete next[key];
  }
  return next as TransactionQuery;
};

/** True when every condition of the saved filter is already in the query. */
export const containsQuery = (query: TransactionQuery, saved: TransactionQuery): boolean =>
  !isEmptyQuery(saved) &&
  SCALARS.every((key) => saved[key] === undefined || query[key] === saved[key]) &&
  LISTS.every((key) => (saved[key] ?? []).every((id) => query[key]?.includes(id)));

export const knownIdsOnly = (
  q: TransactionQuery,
  known: { accountIds: Set<string>; categoryIds: Set<string>; tagIds: Set<string> },
): TransactionQuery => {
  const next = { ...q };
  for (const list of ["account", "category", "tag"] as const)
    for (const mode of ["only", "except"] as const) {
      const key = pickKey(list, mode);
      const ids = next[key]?.filter((id) => known[`${list}Ids`].has(id));
      if (ids?.length) next[key] = ids;
      else delete next[key];
    }
  return next;
};

export const neighborId = (ids: string[], current: string | null, delta: 1 | -1): string | null => {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return delta === 1 ? (ids[0] ?? null) : (ids.at(-1) ?? null);
  return ids[Math.min(ids.length - 1, Math.max(0, at + delta))] ?? null;
};
