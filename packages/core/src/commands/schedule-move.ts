import type { IsoDate, RecurringStream, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { pairedIds } from "../flows/net.ts";
import {
  billsIn,
  type History,
  isCarried,
  nearAmount,
  normalizePayee,
  readHistory,
  type ScheduleEntry,
  suggest,
} from "../schedule/index.ts";
import { MAX_NAME } from "./schedule-input.ts";
import { chargesOf, savable } from "./schedule-refresh.ts";

interface BillDecision {
  streamKey: string;
  decision: "confirmed" | "rejected";
  decidedAt: string;
}

export interface Carried {
  through: string;
  keys: string[];
  entries?: Record<string, string[]>;
}

export interface MoveSources {
  snapshot: Snapshot;
  decisions: BillDecision[];
  streams: RecurringStream[];
  entries: (ScheduleEntry & { updatedAt: string })[];
  deleted: { entry: ScheduleEntry; at: string }[];
  mergedCategories: Record<string, string>;
  carried: Carried | null;
  today: IsoDate;
}

export interface MoveLine {
  key: string;
  merchant: string;
  old: "confirmed" | "rejected" | "undecided";
  outcome: "added" | "changed" | "kept" | "skipped";
  why: string;
  entry: ScheduleEntry | null;
}

export interface ScheduleMove {
  add: ScheduleEntry[];
  change: { entry: ScheduleEntry; updatedAt: string }[];
  carried: Carried;
  lines: MoveLine[];
}

interface Candidate {
  key: string;
  merchant: string;
  old: MoveLine["old"];
  at: string;
  history: History;
}

const MAX_PAYEES = 20;

const keyOfDecision = (d: BillDecision) => `${d.streamKey}|${d.decision}`;

const newDecisions = (decisions: BillDecision[], carried: Carried | null) =>
  carried === null
    ? decisions
    : decisions.filter(
        (d) =>
          d.decidedAt > carried.through ||
          (d.decidedAt === carried.through && !carried.keys.includes(keyOfDecision(d))),
      );

const carriedAfter = (decisions: BillDecision[], before: Carried | null): Carried => {
  const through = decisions.reduce(
    (last, d) => (d.decidedAt > last ? d.decidedAt : last),
    before?.through ?? "",
  );
  const keys = decisions.filter((d) => d.decidedAt === through).map(keyOfDecision);
  const earlier = before && before.through === through ? before.keys : [];
  return {
    through,
    keys: [...new Set([...earlier, ...keys])].sort(),
    entries: before?.entries ?? {},
  };
};

const namesIn = (payees: string[]) => new Set(payees.map(normalizePayee).filter(Boolean));

const samePayee = (
  a: Pick<ScheduleEntry, "payees" | "amountCents">,
  b: Pick<ScheduleEntry, "payees" | "amountCents">,
) => {
  const names = namesIn(a.payees);
  return (
    Math.sign(a.amountCents) === Math.sign(b.amountCents) &&
    b.payees.some((p) => names.has(normalizePayee(p)))
  );
};

const sameAmount = (a: { amountCents: number }, b: { amountCents: number }) =>
  Math.abs(Math.abs(a.amountCents) - Math.abs(b.amountCents)) * 4 <= Math.abs(b.amountCents);

const sameCategory = (a: { categoryId: string | null }, b: { categoryId: string | null }) =>
  !a.categoryId || !b.categoryId || a.categoryId === b.categoryId;

const sameBill = (a: History, b: History) =>
  samePayee(a, b) && sameAmount(a, b) && sameCategory(a, b);

const followed = (categoryId: string, merged: Record<string, string>): string => {
  let found = categoryId;
  for (const seen = new Set<string>(); merged[found] && !seen.has(found); ) {
    seen.add(found);
    found = merged[found] as string;
  }
  return found;
};

const termsIn = (stream: RecurringStream | undefined, merged: Record<string, string>) =>
  stream
    ? { ...stream, categoryId: stream.categoryId && followed(stream.categoryId, merged) }
    : null;

const linesOf = (snapshot: Snapshot): Transaction[] => {
  const lines = countedTransactions(snapshot, true).filter((t) => t.splitOf);
  const split = new Set(lines.map((t) => t.splitOf));
  const posted = new Set(chargesOf(snapshot).map((t) => t.id));
  const whole = snapshot.transactions.filter(
    (t) => !split.has(t.id) && (t.pending || posted.has(t.id)),
  );
  return [...whole, ...lines];
};

const signOf = (rows: Transaction[]) =>
  rows.filter((t) => t.amountCents > 0).length * 2 > rows.length ? 1 : -1;

const reader = (sources: MoveSources) => {
  const byPayee = new Map<string, Transaction[]>();
  for (const t of linesOf(sources.snapshot)) {
    if (t.amountCents === 0 || t.date > sources.today) continue;
    const names = [t.sourceMerchant ?? t.merchant, t.merchant].map(normalizePayee);
    for (const name of new Set(names.filter(Boolean))) {
      const found = byPayee.get(name);
      if (found) found.push(t);
      else byPayee.set(name, [t]);
    }
  }
  const streamsOf = (name: string) =>
    sources.streams.filter((s) => normalizePayee(s.merchant) === name).length;

  const chargesFor = (
    merchant: string,
    categoryId: string | null,
    stream: RecurringStream | undefined,
  ) => {
    const name = normalizePayee(merchant);
    const named = byPayee.get(name) ?? [];
    const posted = named.filter((t) => !t.pending);
    const usable = posted.length ? posted : named;
    const inCategory = usable.filter((t) => t.categoryId === categoryId);
    const paid = inCategory.length ? inCategory : usable;
    const sign = stream ? Math.sign(stream.amountCents) : signOf(paid);
    const own = paid.filter((t) => Math.sign(t.amountCents) === sign);
    const priced = stream && (own.length < 3 || streamsOf(name) > 1);
    return priced ? nearAmount(own, stream.amountCents) : own;
  };

  return (
    merchant: string,
    categoryId: string | null,
    stream: RecurringStream | undefined,
  ): History[] => {
    const own = chargesFor(merchant, categoryId, stream);
    if (!own.length && !stream) return [];
    const terms = termsIn(stream, sources.mergedCategories);
    return billsIn(own).flatMap((rows) => {
      const history = readHistory(rows, merchant, terms, sources.today);
      if (!history) return [];
      return [categoryId && !own.length ? { ...history, categoryId } : history];
    });
  };
};

const skipped = (key: string, merchant: string, old: MoveLine["old"], why: string): MoveLine => ({
  key,
  merchant,
  old,
  outcome: "skipped",
  why,
  entry: null,
});

const fromDecisions = (
  sources: MoveSources,
  read: ReturnType<typeof reader>,
  decisions: BillDecision[],
) => {
  const streams = new Map(sources.streams.map((s) => [s.id, s]));
  const found: Candidate[] = [];
  const lines: MoveLine[] = [];
  for (const decision of decisions) {
    const { streamKey: key, decision: old, decidedAt: at } = decision;
    const stream = streams.get(key);
    const bar = key.lastIndexOf("|");
    const merchant = stream?.merchant ?? (bar > 0 ? key.slice(0, bar) : "");
    const inKey = bar > 0 ? key.slice(bar + 1) : "";
    const category = inKey || stream?.categoryId || null;
    const categoryId = category && followed(category, sources.mergedCategories);
    const bills = merchant ? read(merchant, categoryId, stream) : [];
    found.push(...bills.map((history) => ({ key, merchant, old, at, history })));
    if (!bills.length) lines.push(skipped(key, merchant || key, old, "no charge and no stream"));
  }
  return { found, lines };
};

const latestFirst = (a: Candidate, b: Candidate) =>
  b.at.localeCompare(a.at) ||
  Number(b.old === "rejected") - Number(a.old === "rejected") ||
  a.key.localeCompare(b.key);

const onePerBill = (candidates: Candidate[]) => {
  const kept: Candidate[] = [];
  const twins: [key: string, of: string][] = [];
  const lines: MoveLine[] = [];
  for (const next of [...candidates].sort(latestFirst)) {
    const first = kept.find((k) => sameBill(k.history, next.history));
    if (!first) {
      kept.push({ ...next });
      continue;
    }
    const payees = [...first.history.payees, ...next.history.payees];
    const names = new Map(payees.map((p) => [normalizePayee(p), p]));
    first.history = { ...first.history, payees: [...names.values()].slice(0, MAX_PAYEES) };
    lines.push(skipped(next.key, next.merchant, next.old, `same bill as ${first.key}`));
    twins.push([next.key, first.key]);
  }
  return { kept, lines, twins };
};

const freeId = (history: History, taken: Set<string>): string => {
  const base = `moved:${history.kind}:${normalizePayee(history.payees[0] ?? history.name)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}:${n}`;
  taken.add(id);
  return id;
};

const entryFrom = (
  { history: { supported: _, ...history }, old }: Candidate,
  taken: Set<string>,
): ScheduleEntry => {
  const rejected = old === "rejected";
  return savable({
    ...history,
    amountFrom: null,
    name: history.name.slice(0, MAX_NAME),
    amountVaries: rejected || history.amountVaries,
    endsOn: rejected ? null : history.endsOn,
    id: freeId(history as History, taken),
    state: old === "confirmed" ? "confirmed" : rejected ? "dismissed" : "suggested",
    strength: old === "undecided" ? "strong" : null,
    dismissedEdits: [],
  });
};

const decided = (entry: ScheduleEntry, old: MoveLine["old"]): ScheduleEntry | null => {
  if (old === "rejected")
    return entry.state === "dismissed" ? null : { ...entry, state: "dismissed", strength: null };
  const agrees = entry.state === "confirmed" && entry.endsOn === null;
  return agrees ? null : { ...entry, state: "confirmed", strength: null, endsOn: null };
};

const isManual = (entry: ScheduleEntry) => entry.id.startsWith("manual:");

const matching = <T extends ScheduleEntry>(entries: T[], history: History): T[] => {
  const priced = entries.filter((e) => samePayee(e, history) && sameAmount(e, history));
  const filed = priced.filter((e) => sameCategory(e, history));
  return filed.length ? filed : priced.filter((e) => e.amountCents === history.amountCents);
};

const redecided = (sources: MoveSources) => {
  const change: ScheduleMove["change"] = [];
  const lines: MoveLine[] = [];
  const rest: BillDecision[] = [];
  for (const decision of newDecisions(sources.decisions, sources.carried)) {
    const { streamKey: key, decision: old, decidedAt: at } = decision;
    const ids = new Set(sources.carried?.entries?.[key]);
    const own = sources.entries.filter((e) => ids.has(e.id));
    const merchant = key.slice(0, key.lastIndexOf("|")) || key;
    if (sources.deleted.some((d) => ids.has(d.entry.id) && d.at >= at) && !own.length)
      lines.push(skipped(key, merchant, old, "you deleted it later"));
    else if (!own.length) rest.push(decision);
    for (const { updatedAt, ...entry } of own) {
      const later = entry.state === "suggested" || at > updatedAt;
      const next = later ? decided(entry, old) : null;
      if (next) change.push({ entry: next, updatedAt });
      const why = later ? (next ? "decided later" : "already there") : "the later change wins";
      const outcome = next ? "changed" : "kept";
      lines.push({ key, merchant, old, outcome, why, entry: next ?? entry });
    }
  }
  return { change, lines, rest };
};

const madeBy = (
  before: Record<string, string[]>,
  lines: MoveLine[],
  twins: [string, string][],
): Record<string, string[]> => {
  const made = new Map(Object.entries(before).map(([key, ids]) => [key, new Set(ids)]));
  const add = (key: string, ids: Iterable<string>) => {
    const found = made.get(key) ?? new Set<string>();
    for (const id of ids) found.add(id);
    if (found.size) made.set(key, found);
  };
  for (const { key, entry } of lines) if (entry) add(key, [entry.id]);
  for (const [key, of] of twins) add(key, made.get(of) ?? []);
  return Object.fromEntries([...made].map(([key, ids]) => [key, [...ids].sort()]));
};

export const scheduleMove = (sources: MoveSources): ScheduleMove => {
  const read = reader(sources);
  const again = redecided(sources);
  const decisions = fromDecisions(sources, read, again.rest);
  const { kept, lines: skippedTwins, twins } = onePerBill(decisions.found);
  const lines = [...again.lines, ...decisions.lines, ...skippedTwins];
  const taken = new Set(
    [...sources.entries, ...sources.deleted.map((d) => d.entry)].map((e) => e.id),
  );
  const add: ScheduleEntry[] = [];
  const change: ScheduleMove["change"] = [...again.change];
  const line = (
    c: Candidate,
    outcome: MoveLine["outcome"],
    why: string,
    entry: ScheduleEntry | null,
  ) => lines.push({ key: c.key, merchant: c.merchant, old: c.old, outcome, why, entry });
  const added = (c: Candidate, why: string) => {
    const entry = entryFrom(c, taken);
    add.push(entry);
    line(c, "added", why, entry);
  };

  for (const candidate of kept) {
    const matches = matching(sources.entries, candidate.history);
    const own = matches.length
      ? undefined
      : sources.entries.find((e) => isManual(e) && samePayee(e, candidate.history));
    if (own) line(candidate, "kept", "the manual entry wins", own);
    for (const { updatedAt, ...entry } of matches) {
      const later = entry.state === "suggested" || candidate.at > updatedAt;
      const next = later ? decided(entry, candidate.old) : null;
      if (next) change.push({ entry: next, updatedAt });
      const why = later ? "already there" : "the later change wins";
      line(candidate, next ? "changed" : "kept", next ? "decided later" : why, next ?? entry);
    }
    if (matches.length || own) continue;
    const deleted = sources.deleted.filter((d) => d.at >= candidate.at).map((d) => d.entry);
    const gone = matching(deleted, candidate.history).length > 0;
    if (gone) line(candidate, "skipped", "you deleted it later", null);
    else added(candidate, "decision");
  }
  if (sources.carried === null) undecided(sources, read, add, taken, lines);
  const carried = carriedAfter(sources.decisions, sources.carried);
  carried.entries = madeBy(carried.entries ?? {}, lines, twins);
  return { add, change, carried, lines };
};

const undecided = (
  sources: MoveSources,
  read: ReturnType<typeof reader>,
  add: ScheduleEntry[],
  taken: Set<string>,
  lines: MoveLine[],
) => {
  const decided = new Set(sources.decisions.map((d) => d.streamKey));
  const known = () => [...sources.entries, ...sources.deleted.map((d) => d.entry), ...add];
  const owned = sources.entries.filter((e) => e.state !== "suggested" || isCarried(e));
  const found = suggest(
    chargesOf(sources.snapshot),
    [...owned, ...add],
    sources.today,
    sources.snapshot.categories,
    sources.snapshot.transactions,
    pairedIds(sources.snapshot),
  ).map(savable);
  for (const stream of sources.streams) {
    if (decided.has(stream.id) || stream.rejected) continue;
    const { id: key, merchant } = stream;
    const [history] = read(merchant, stream.categoryId, stream);
    const terms = {
      payees: history?.payees ?? [merchant],
      amountCents: stream.amountCents,
      categoryId: history?.categoryId ?? stream.categoryId,
    };
    const covers = (e: ScheduleEntry) =>
      samePayee(e, terms) && (isManual(e) || (sameAmount(e, terms) && sameCategory(e, terms)));
    const note = (outcome: MoveLine["outcome"], why: string, entry: ScheduleEntry | null) =>
      lines.push({ key, merchant, old: "undecided", outcome, why, entry });
    const covered = known().find(covers);
    if (covered) {
      note("kept", "already there", covered);
      continue;
    }
    const suggestions = found.filter(covers);
    for (const entry of suggestions) {
      add.push(entry);
      taken.add(entry.id);
      note("added", "suggested", entry);
    }
    if (suggestions.length) continue;
    if (!history?.supported || stream.source === "detected") {
      note("skipped", "no recent charges support it", null);
      continue;
    }
    const candidate = { key, merchant, old: "undecided" as const, at: "", history };
    const entry = entryFrom(candidate, taken);
    add.push(entry);
    note("added", "imported", entry);
  }
};
