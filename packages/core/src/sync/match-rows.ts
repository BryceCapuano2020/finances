import { addDays } from "../dates.ts";
import { pairRows } from "./pair-rows.ts";
import type { MatchableRow, RowMatches, RowPair } from "./types.ts";
import { looselySame, sharedWords, words } from "./words.ts";

const DAYS = 3;
const NEAR = 0.2;
const POSTED_DAYS = 5;

interface Candidate {
  plaid: MatchableRow;
  monarch: MatchableRow;
  days: number;
  gap: number;
}

const text = (r: MatchableRow) => `${r.merchant} ${r.raw_description}`;

const isSure = (c: Candidate) => c.gap === 0 && looselySame(text(c.plaid), text(c.monarch));

const isTwin = (c: Candidate) => c.gap === 0 && c.days === 0;

const isLikely = (c: Candidate) => {
  const [a, b] = [c.plaid.amount_cents, c.monarch.amount_cents];
  return (
    isTwin(c) ||
    (Math.sign(a) === Math.sign(b) &&
      c.gap <= NEAR * Math.max(Math.abs(a), Math.abs(b)) &&
      sharedWords(words(c.plaid.merchant), words(c.monarch.merchant)) > 0)
  );
};

const OFFSETS = Array.from({ length: 2 * DAYS + 1 }, (_, i) => i - DAYS);

const candidates = (plaid: MatchableRow[], monarch: MatchableRow[]): Candidate[] => {
  const byDate = new Map<string, MatchableRow[]>();
  for (const m of monarch) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  return plaid.flatMap((p) =>
    OFFSETS.flatMap((offset) =>
      (byDate.get(addDays(p.date, offset)) ?? []).map((m) => ({
        plaid: p,
        monarch: m,
        days: Math.abs(offset),
        gap: Math.abs(p.amount_cents - m.amount_cents),
      })),
    ),
  );
};

const byCloseness = (a: Candidate, b: Candidate) =>
  a.gap - b.gap ||
  a.days - b.days ||
  a.plaid.id.localeCompare(b.plaid.id) ||
  a.monarch.id.localeCompare(b.monarch.id);

const take = (pool: Candidate[], used: Set<string>) => {
  const pairs: RowPair[] = [];
  for (const c of pool) {
    const keys = [`p:${c.plaid.id}`, `m:${c.monarch.id}`];
    if (keys.some((k) => used.has(k))) continue;
    for (const k of keys) used.add(k);
    pairs.push({ plaid_id: c.plaid.id, monarch_id: c.monarch.id });
  }
  return pairs;
};

export const matchRows = (plaid: MatchableRow[], monarch: MatchableRow[]): RowMatches => {
  const pool = candidates(plaid, monarch).sort(byCloseness);
  const used = new Set<string>();
  const sure = take(pool.filter(isSure), used);
  const likely = take(
    pool.filter((c) => !isSure(c) && isLikely(c)),
    used,
  );
  const unpaired = (rows: MatchableRow[], side: "p" | "m") =>
    rows.filter((r) => !used.has(`${side}:${r.id}`));
  const posted = pairRows(unpaired(plaid, "p"), unpaired(monarch, "m"), POSTED_DAYS).pairs.map(
    (p) => ({ plaid_id: p.left.id, monarch_id: p.right.id }),
  );
  for (const p of posted) used.add(`p:${p.plaid_id}`).add(`m:${p.monarch_id}`);
  likely.push(...posted);
  const dates = (rows: MatchableRow[]) => rows.map((r) => r.date).sort();
  const [oldestMonarch, newestMonarch] = [dates(monarch)[0], dates(monarch).at(-1)];
  const oldestPlaid = dates(plaid)[0];
  const left = plaid.filter((p) => !used.has(`p:${p.id}`));
  const kept = monarch.filter((m) => !used.has(`m:${m.id}`));
  const isHistory = (p: MatchableRow) =>
    !oldestMonarch || !newestMonarch || p.date < oldestMonarch || p.date > newestMonarch;
  const isOlder = (m: MatchableRow) => !oldestPlaid || m.date < oldestPlaid;
  return {
    sure,
    likely,
    unmatched_plaid: left.filter((p) => !isHistory(p)).map((p) => p.id),
    unmatched_monarch: kept.filter((m) => !isOlder(m)).map((m) => m.id),
    older_monarch: kept.filter(isOlder).map((m) => m.id),
    history: left.filter(isHistory).map((p) => p.id),
  };
};
