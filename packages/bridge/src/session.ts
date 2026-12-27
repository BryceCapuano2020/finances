import {
  historyStart,
  type Snapshot,
  type Transaction,
  type TransactionQuery,
} from "@finances/core";
import { OLDER_PAGE, olderPath, type PageCursor } from "@finances/views/transaction-pages";
import { answer, failure } from "./answer.ts";
import type { Change, Reply } from "./change.ts";
import { keptBankEdits } from "./connection-edits.ts";
import { makers } from "./edits.ts";
import { encode } from "./encode.ts";
import {
  FINDS_OLDER_ROWS,
  type History,
  type HistoryCache,
  historyCache,
  historyInput,
  historyState,
  readsHistory,
  sameRows,
  showsWhileReading,
  widened,
} from "./history.ts";
import { type Input, parseInput } from "./input.ts";
import { LIST_NAMES, type Lists } from "./lists.ts";
import type { View } from "./views/context.ts";
import { views } from "./views/index.ts";
import { applied, type World } from "./world.ts";

interface Made {
  token: number;
  change: Change;
  confirmed: number | null;
  replies: Reply[];
  undone: boolean;
  undoes: number | null;
}

interface Pages {
  query: TransactionQuery;
  after?: PageCursor;
  done: boolean;
  count: number;
}

interface Reread {
  queue: { query: TransactionQuery; left: number }[];
  rows: Transaction[];
  pages: Map<string, Pages>;
  mark: number;
}

interface Held {
  saved: World;
  shown: World;
  today: string;
  edits: Made[];
  answers: Map<string, string>;
  pages: Map<string, Pages>;
  reread?: Reread;
  longer?: { of: World; value: Snapshot | "failed" };
  history?: History | undefined;
  asked?: { of: Snapshot; mark: number } | undefined;
  cache: HistoryCache;
  rereading?: boolean;
}

let held: Held | null = null;
let tokens = 0;
let confirmations = 0;

const current = (): Held => {
  if (!held) throw new Error("Not open");
  return held;
};

const parseSnapshot = (json: string): Snapshot => {
  const value = parseInput(json);
  for (const key of ["accounts", "categories", "transactions"])
    if (!Array.isArray(value[key])) throw new Error("Not a snapshot");
  return value as unknown as Snapshot;
};

const replay = (world: World, edits: Made[]): World =>
  edits.reduce((w, e) => applied(w, e.change.apply), world);

const pending = (edits: Made[]) => edits.filter((e) => e.confirmed === null);

const show = (state: Held) => {
  state.shown = replay(state.saved, pending(state.edits));
  state.answers.clear();
};

export const open = (json: string, today: string, since?: number): string =>
  answer(() => {
    const snapshot = parseSnapshot(json);
    const edits = held?.edits ?? [];
    const missed = edits.filter(
      (e) => e.confirmed !== null && since !== undefined && e.confirmed > since,
    );
    const loaded = new Set(snapshot.transactions.map((t) => t.id));
    const older = (held?.saved.older ?? []).filter((t) => !loaded.has(t.id));
    const before = held?.saved.snapshot as Lists | undefined;
    const lists = Object.fromEntries(
      LIST_NAMES.flatMap((name) => (before?.[name] ? [[name, before[name]]] : [])),
    );
    const kept = { ...lists, ...keptBankEdits(before, since !== undefined), ...snapshot };
    const saved = replay({ snapshot: kept, older }, missed);
    const pages = held?.pages ?? new Map();
    held = {
      saved,
      shown: replay(saved, pending(edits)),
      today,
      edits,
      answers: new Map(),
      pages,
      history: held?.history,
      asked: held?.asked,
      cache: held?.cache ?? historyCache(),
    };
    return { changed: missed.length > 0 };
  });

export const put = (name: string, json: string): string =>
  answer(() => {
    const state = current();
    const list: unknown = JSON.parse(json);
    if (!LIST_NAMES.some((n) => n === name) || !Array.isArray(list)) throw new Error("Not a list");
    state.saved = {
      ...state.saved,
      snapshot: { ...state.saved.snapshot, [name]: list } as Lists,
    };
    show(state);
    return { put: true };
  });

export const putLonger = (json: string): string =>
  answer(() => {
    const state = current();
    const value = json
      ? replay({ snapshot: parseSnapshot(json), older: [] }, pending(state.edits)).snapshot
      : "failed";
    state.longer = { of: state.shown, value };
    state.answers.clear();
    return { put: true };
  });

const patched = (value: Snapshot, edits: Made[]): Snapshot =>
  replay({ snapshot: value, older: [] }, edits).snapshot;

export const historyRequest = (retry = false): string =>
  answer(() => {
    const state = current();
    if (retry) {
      delete state.history;
      state.answers.clear();
    }
    const known = historyState(state.history, state.saved.snapshot);
    const failed = state.history?.failed;
    const waits =
      known === "stale" && (state.rereading || (failed && sameRows(failed, state.saved.snapshot)));
    if (waits || known === "ready" || known === "failed") return { request: null };
    state.asked = { of: state.saved.snapshot, mark: confirmations };
    return { request: { method: "GET", path: `api/snapshot?to=${state.today}` } };
  });

export const putHistory = (json: string): string =>
  answer(() => {
    const state = current();
    const { asked } = state;
    if (!asked) return { put: false };
    const missed = state.edits.filter((e) => e.confirmed !== null && e.confirmed > asked.mark);
    const value = json ? patched(parseSnapshot(json), missed) : "failed";
    const kept = state.history;
    state.history =
      value === "failed" && kept && kept.value !== "failed"
        ? { ...kept, failed: asked.of }
        : { of: asked.of, value };
    delete state.asked;
    show(state);
    return { put: true };
  });

export const close = (): void => {
  held = null;
};

const seen = ({ history, edits, cache, saved, shown }: Held): Snapshot | undefined => {
  if (!history || history.value === "failed") return;
  const read = cache.edited(history.value, ...pending(edits).map((e) => e.change.apply));
  return sameRows(history.of, saved.snapshot) ? read : cache.joined(shown.snapshot, read);
};

const drawn = (state: Held, name: string, make: View, params: Input): object => {
  const { shown, today, history } = state;
  const longer = state.longer?.of === shown ? { longer: state.longer.value } : {};
  const without = pending(state.edits).flatMap((e) => e.change.removes ?? []);
  const input = { ...params, ...longer, ...(without.length ? { without } : {}) };
  const { snapshot } = shown;
  const data = seen(state);
  const older = FINDS_OLDER_ROWS.has(name) ? widened(shown, data).older : shown.older;
  if (!readsHistory(name, params, shown, today, data))
    return make({ snapshot, older, today }, input);
  const status = historyState(history, state.saved.snapshot);
  if (!data || status === "loading")
    return showsWhileReading(name)
      ? { ...make({ snapshot, older, today }, input), historyRead: status, historyPartial: true }
      : { historyRead: status };
  const long = historyInput(name, input, snapshot, data, today, state.cache);
  return {
    ...make({ snapshot: long.snapshot, older, today }, long.params),
    ...long.extra,
    historyRead: status,
  };
};

export const view = (name: string, params: string): string => {
  try {
    const state = current();
    const key = `${name} ${params}`;
    const known = state.answers.get(key);
    if (known !== undefined) return known;
    const make = Object.hasOwn(views, name) ? views[name] : undefined;
    if (!make) throw new Error(`Unknown view: ${name}`);
    const made = encode(drawn(state, name, make, parseInput(params)));
    state.answers.set(key, made);
    return made;
  } catch (error) {
    return failure(error);
  }
};

const undoing = (state: Held, token: number): Change => {
  const made = state.edits.find((e) => e.token === token && !e.undone);
  if (!made?.change.undo) throw new Error("Nothing to undo");
  made.undone = true;
  return made.change.undo(made.replies, widened(state.shown, seen(state)));
};

export const edit = (name: string, input: string): string =>
  answer(() => {
    const state = current();
    const make = Object.hasOwn(makers, name) ? makers[name] : undefined;
    if (!make) throw new Error(`Unknown edit: ${name}`);
    const token = tokens + 1;
    let undoes: number | null = null;
    const change = make(
      {
        world: widened(state.shown, seen(state)),
        today: state.today,
        localId: `local-${token}`,
        undo: (of) => {
          const undone = undoing(state, of);
          undoes = of;
          return undone;
        },
      },
      parseInput(input) as Input,
    );
    tokens = token;
    state.edits.push({ token, change, confirmed: null, replies: [], undone: false, undoes });
    show(state);
    const { label, requests, id = null, row = null, reread = false } = change;
    return { token, label, requests, id, row, reread };
  });

const parsedReply = (text: string): Reply => {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as Reply) : {};
  } catch {
    return {};
  }
};

export const confirm = (token: number, replies: string[] = []): string => {
  const made = held?.edits.find((e) => e.token === token && e.confirmed === null);
  if (!held || !made) return encode({});
  made.replies = replies.map(parsedReply);
  if (made.change.settle) made.change.apply = made.change.settle(made.replies);
  made.confirmed = ++confirmations;
  held.saved = applied(held.saved, made.change.apply);
  if (made.change.reread) held.rereading = true;
  const { history } = held;
  if (history && history.value !== "failed")
    held.history = { ...history, value: patched(history.value, [made]) };
  show(held);
  const label = made.change.settledLabel?.(made.replies);
  return encode(label ? { label } : {});
};

export const revert = (token: number): void => {
  const at = held?.edits.findIndex((e) => e.token === token && e.confirmed === null) ?? -1;
  if (!held || at < 0) return;
  const [failed] = held.edits.splice(at, 1);
  const original = held.edits.find((e) => e.token === failed?.undoes);
  if (original) original.undone = false;
  show(held);
};

const queryOf = (params: string): TransactionQuery =>
  (parseInput(params).query ?? {}) as TransactionQuery;

const nextPage = (state: Held, params: string): string | null => {
  const query = queryOf(params);
  const pages = state.pages.get(JSON.stringify(query));
  if (pages?.done) return null;
  return olderPath(query, historyStart(state.today), pages?.after);
};

export const olderRequest = (params: string): string =>
  answer(() => {
    const path = nextPage(current(), params);
    return { request: path ? { method: "GET", path } : null };
  });

const rowsOf = (json: string): Transaction[] => {
  const page: unknown = JSON.parse(json);
  if (!Array.isArray(page)) throw new Error("Not a list of transactions");
  return page as Transaction[];
};

const turned = (pages: Map<string, Pages>, query: TransactionQuery, rows: Transaction[]) => {
  const key = JSON.stringify(query);
  const last = rows.at(-1);
  pages.set(key, {
    query,
    ...(last ? { after: { date: last.date, id: last.id } } : {}),
    done: rows.length < OLDER_PAGE,
    count: (pages.get(key)?.count ?? 0) + 1,
  });
};

export const addOlder = (params: string, json: string): string =>
  answer(() => {
    const state = current();
    const rows = rowsOf(json);
    turned(state.pages, queryOf(params), rows);
    const known = new Set(
      [...state.saved.snapshot.transactions, ...state.saved.older].map((t) => t.id),
    );
    state.saved = {
      ...state.saved,
      older: [...state.saved.older, ...rows.filter((t) => !known.has(t.id))],
    };
    show(state);
    return { added: true };
  });

const swapOlder = (state: Held, { rows, pages, mark }: Reread) => {
  const skipped = new Set(state.saved.snapshot.transactions.map((t) => t.id));
  const older = rows.filter((t) => !skipped.has(t.id) && skipped.add(t.id));
  const missed = state.edits.filter((e) => e.confirmed !== null && e.confirmed > mark);
  state.saved = {
    ...state.saved,
    older: replay({ snapshot: state.saved.snapshot, older }, missed).older,
  };
  state.pages = pages;
  show(state);
};

const rereadNext = (state: Held): { request: { method: string; path: string } | null } => {
  const { reread } = state;
  const next = reread?.queue[0];
  if (!reread || !next) {
    if (reread?.pages.size) swapOlder(state, reread);
    delete state.reread;
    return { request: null };
  }
  const after = reread.pages.get(JSON.stringify(next.query))?.after;
  const path = olderPath(next.query, historyStart(state.today), after);
  if (path === null) {
    reread.queue.shift();
    return rereadNext(state);
  }
  return { request: { method: "GET", path } };
};

export const rereadStart = (): string =>
  answer(() => {
    const state = current();
    state.reread = {
      queue: [...state.pages.values()].map((p) => ({ query: p.query, left: p.count })),
      rows: [],
      pages: new Map(),
      mark: confirmations,
    };
    return rereadNext(state);
  });

export const rereadAdd = (json: string): string =>
  answer(() => {
    const state = current();
    const { reread } = state;
    const next = reread?.queue[0];
    if (!reread || !next) return { request: null };
    const rows = rowsOf(json);
    reread.rows.push(...rows);
    turned(reread.pages, next.query, rows);
    next.left -= 1;
    if (next.left <= 0 || rows.length < OLDER_PAGE) reread.queue.shift();
    return rereadNext(state);
  });

export const mark = (): string => encode({ mark: confirmations });

export const text = (): string => answer(() => current().saved.snapshot);
