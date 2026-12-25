import {
  historyLimits,
  monthOf,
  needsHistory,
  type Period,
  parentId,
  parsePeriod,
  periodParam,
  type Snapshot,
} from "@finances/core";
import type { Input } from "./input.ts";
import type { World } from "./world.ts";

export interface History {
  of: Snapshot;
  value: Snapshot | "failed";
}

export type HistoryState = "loading" | "failed" | "stale" | "ready";

const VIEW_ONLY = new Set(["preferences", "viewSettings", "savedFilters", "insights"]);

export const sameRows = (a: Snapshot, b: Snapshot): boolean =>
  Object.keys({ ...a, ...b }).every((key) => {
    const [was, now] = [a[key as keyof Snapshot], b[key as keyof Snapshot]];
    if (VIEW_ONLY.has(key) || was === now) return true;
    return key === "accounts" && JSON.stringify(was) === JSON.stringify(now);
  });

export const historyState = (kept: History | undefined, saved: Snapshot): HistoryState => {
  if (!kept) return "loading";
  const fresh = sameRows(kept.of, saved);
  if (kept.value === "failed") return fresh ? "failed" : "loading";
  return fresh ? "ready" : "stale";
};

const screenPeriod = (params: Input, today: string): Period => {
  const held = params.period as Period | undefined;
  const asked = typeof params.p === "string" ? params.p : held ? periodParam(held) : null;
  return parsePeriod(asked, today);
};

const monthPeriod = (params: Input, today: string): Period | null =>
  typeof params.month === "string" ? parsePeriod(`month:${params.month}-01`, today) : null;

const PERIODS: Record<string, (params: Input, today: string) => Period | null> = {
  overview: screenPeriod,
  cashFlow: screenPeriod,
  categoryPage: monthPeriod,
  merchantPage: monthPeriod,
  bill: monthPeriod,
};

export const FINDS_OLDER_ROWS = new Set(["splitDraft", "tagChoices"]);

const has = (rows: readonly { id: string }[], id: string) => rows.some((t) => t.id === id);

const onlyInHistory = (params: Input, { snapshot, older }: World, history?: History): boolean => {
  if (typeof params.id !== "string" || !history || history.value === "failed") return false;
  const id = parentId(params.id);
  return !has(snapshot.transactions, id) && !has(older, id) && has(history.value.transactions, id);
};

export const readsHistory = (
  name: string,
  params: Input,
  world: World,
  today: string,
  history?: History,
): boolean => {
  if (name === "transaction") return onlyInHistory(params, world, history);
  const period = PERIODS[name]?.(params, today);
  return !!period && needsHistory(world.snapshot, period, today);
};

export const historyInput = (
  name: string,
  params: Input,
  shown: Snapshot,
  data: Snapshot,
  today: string,
) => {
  const { preferences, viewSettings, savedFilters, insights } = shown as Snapshot & Input;
  const snapshot = {
    ...data,
    ...(preferences ? { preferences } : {}),
    ...(viewSettings ? { viewSettings } : {}),
    ...(savedFilters ? { savedFilters } : {}),
    ...(insights ? { insights } : {}),
  } as Snapshot;
  const row = name === "transaction" && data.transactions.find((t) => t.id === params.id);
  return {
    snapshot,
    params: { ...params, historyFrom: historyLimits(shown, today).first },
    extra: row ? { month: monthOf(row.date) } : {},
  };
};

export const widened = ({ snapshot, older }: World, history?: History): World => {
  if (!history || history.value === "failed") return { snapshot, older };
  const known = new Set([...snapshot.transactions, ...older].map((t) => t.id));
  return {
    snapshot,
    older: [...older, ...history.value.transactions.filter((t) => !known.has(t.id))],
  };
};
