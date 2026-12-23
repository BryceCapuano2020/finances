import { editNeedsReread, type Snapshot } from "@finances/core";
import { answer, failure } from "./answer.ts";
import { findRow, type Reviewed, reviewRequest, withReviewed } from "./edits.ts";
import { encode } from "./encode.ts";
import { flag, type Input, num, parseInput, text as textOf } from "./input.ts";
import { views } from "./views/index.ts";

interface Edit extends Reviewed {
  token: number;
  before: boolean;
  confirmed: number | null;
}

interface Held {
  saved: Snapshot;
  shown: Snapshot;
  today: string;
  edits: Edit[];
  answers: Map<string, string>;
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

const withPending = (saved: Snapshot, edits: Edit[]): Snapshot =>
  edits.filter((e) => e.confirmed === null).reduce(withReviewed, saved);

const show = (state: Held, shown: Snapshot) => {
  state.shown = shown;
  state.answers.clear();
};

export const open = (json: string, today: string, since?: number): string =>
  answer(() => {
    const fresh = parseSnapshot(json);
    const edits = held?.edits ?? [];
    const missed = edits.filter(
      (e) => e.confirmed !== null && since !== undefined && e.confirmed > since,
    );
    const saved = missed.reduce(withReviewed, fresh);
    held = { saved, shown: withPending(saved, edits), today, edits, answers: new Map() };
    return { changed: missed.length > 0 };
  });

export const close = (): void => {
  held = null;
};

export const view = (name: string, params: string): string => {
  try {
    const state = current();
    const key = `${name} ${params}`;
    const known = state.answers.get(key);
    if (known !== undefined) return known;
    const make = Object.hasOwn(views, name) ? views[name] : undefined;
    if (!make) throw new Error(`Unknown view: ${name}`);
    const made = encode(make({ snapshot: state.shown, today: state.today }, parseInput(params)));
    state.answers.set(key, made);
    return made;
  } catch (error) {
    return failure(error);
  }
};

const changes: Record<string, (state: Held, input: Input) => Reviewed> = {
  review: (_, input) => ({ id: textOf(input, "id"), reviewed: flag(input, "reviewed") }),
  undo: ({ edits }, input) => {
    const token = num(input, "token");
    const made = edits.find((e) => e.token === token);
    if (!made) throw new Error("Nothing to undo");
    return { id: made.id, reviewed: made.before };
  },
};

export const edit = (name: string, input: string): string =>
  answer(() => {
    const state = current();
    const change = Object.hasOwn(changes, name) ? changes[name] : undefined;
    if (!change) throw new Error(`Unknown edit: ${name}`);
    const next = change(state, parseInput(input));
    const row = findRow(state.shown, next.id);
    if (!row) throw new Error("Transaction not found");
    const made = { ...next, token: ++tokens, before: row.reviewed, confirmed: null };
    state.edits.push(made);
    show(state, withReviewed(state.shown, made));
    return { token: made.token, ...reviewRequest(made), reread: editNeedsReread(state.shown) };
  });

export const confirm = (token: number): void => {
  const made = held?.edits.find((e) => e.token === token && e.confirmed === null);
  if (!held || !made) return;
  const inOrder = held.edits.find((e) => e.confirmed === null) === made;
  made.confirmed = ++confirmations;
  held.saved = withReviewed(held.saved, made);
  if (!inOrder) show(held, withPending(held.saved, held.edits));
};

export const revert = (token: number): void => {
  const at = held?.edits.findIndex((e) => e.token === token && e.confirmed === null) ?? -1;
  if (!held || at < 0) return;
  held.edits.splice(at, 1);
  show(held, withPending(held.saved, held.edits));
};

export const mark = (): string => encode({ mark: confirmations });

export const text = (): string => answer(() => current().saved);
