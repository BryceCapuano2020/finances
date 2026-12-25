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
import { personLacksRows } from "@finances/views/person";
import type { Input } from "./input.ts";
import type { Apply, World } from "./world.ts";

export interface History {
  of: Snapshot;
  value: Snapshot | "failed";
  failed?: Snapshot;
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

const PARTIAL: Record<string, (params: Input, world: World, today: string) => boolean> = {
  personPage: (params, { snapshot }, today) =>
    typeof params.id === "string" &&
    personLacksRows(snapshot, params.id, params.all === true, today),
};

export const showsWhileReading = (name: string): boolean => Object.hasOwn(PARTIAL, name);

export const FINDS_OLDER_ROWS = new Set(["splitDraft", "tagChoices"]);

const has = (rows: readonly { id: string }[], id: string) => rows.some((t) => t.id === id);

const onlyInHistory = (params: Input, { snapshot, older }: World, data?: Snapshot): boolean => {
  if (typeof params.id !== "string" || !data) return false;
  const id = parentId(params.id);
  return !has(snapshot.transactions, id) && !has(older, id) && has(data.transactions, id);
};

export const readsHistory = (
  name: string,
  params: Input,
  world: World,
  today: string,
  data?: Snapshot,
): boolean => {
  if (name === "transaction") return onlyInHistory(params, world, data);
  if (showsWhileReading(name)) return !!PARTIAL[name]?.(params, world, today);
  const period = PERIODS[name]?.(params, today);
  return !!period && needsHistory(world.snapshot, period, today);
};

const last = <A extends unknown[], R>(make: (...args: A) => R) => {
  let known: { args: A; made: R } | undefined;
  return (...args: A): R => {
    const held = known;
    if (held?.args.length === args.length && args.every((a, i) => a === held.args[i]))
      return held.made;
    known = { args, made: make(...args) };
    return known.made;
  };
};

const joined = (loaded: Snapshot, held: Snapshot): Snapshot => {
  const { older, evidence: _, transactions, ...current } = loaded;
  if (!older) return loaded;
  const ids = new Set(transactions.map((t) => t.id));
  const before = held.transactions.filter((t) => t.date < older.before && !ids.has(t.id));
  return { ...held, ...current, transactions: [...transactions, ...before] };
};

export const historyCache = () => ({
  joined: last(joined),
  edited: last((value: Snapshot, ...applies: Apply[]) =>
    applies.reduce((snapshot, apply) => apply(snapshot), value),
  ),
  dressed: last(
    (
      data: Snapshot,
      preferences: unknown,
      viewSettings: unknown,
      savedFilters: unknown,
      insights: unknown,
    ) =>
      ({
        ...data,
        ...(preferences ? { preferences } : {}),
        ...(viewSettings ? { viewSettings } : {}),
        ...(savedFilters ? { savedFilters } : {}),
        ...(insights ? { insights } : {}),
      }) as Snapshot,
  ),
});

export type HistoryCache = ReturnType<typeof historyCache>;

export const historyInput = (
  name: string,
  params: Input,
  shown: Snapshot,
  data: Snapshot,
  today: string,
  cache: HistoryCache,
) => {
  const { preferences, viewSettings, savedFilters, insights } = shown as Snapshot & Input;
  const snapshot = cache.dressed(data, preferences, viewSettings, savedFilters, insights);
  const row = name === "transaction" && data.transactions.find((t) => t.id === params.id);
  return {
    snapshot,
    params: { ...params, historyFrom: historyLimits(shown, today).first },
    extra: row ? { month: monthOf(row.date) } : {},
  };
};

export const widened = ({ snapshot, older }: World, data?: Snapshot): World => {
  if (!data) return { snapshot, older };
  const known = new Set([...snapshot.transactions, ...older].map((t) => t.id));
  return {
    snapshot,
    older: [...older, ...data.transactions.filter((t) => !known.has(t.id))],
  };
};
