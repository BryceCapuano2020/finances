import type { SeenRow } from "./guard.ts";
import { parseRecord, type StoredRow } from "./read.ts";
import { snapshotSql } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

interface Line {
  month: string;
  category_id: string;
  planned_cents: number;
  rollover_cents: number;
  source: string | null;
}

const redoneMerges = (rows: StoredRow[]) => {
  const removed = new Set(
    rows.filter((r) => r.tbl === "categories" && r.before_json === null).map((r) => r.key_json),
  );
  return rows.flatMap((r) => {
    const merge = r.tbl === "category_merges" && removed.has(r.key_json);
    const into = merge ? parseRecord(r.before_json)?.into_id : undefined;
    const [from] = JSON.parse(r.key_json) as string[];
    return into && from ? [{ from, into: String(into) }] : [];
  });
};

const keyOf = (month: string, category: string) => JSON.stringify([month, category]);

const categoryOf = (key: string) => (JSON.parse(key) as string[])[1] ?? "";

const REVERSED = `SELECT b.id AS batch_id, r.tbl, r.key_json, r.before_json, r.after_json
  FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
  WHERE b.undone_by = ?1 AND r.tbl IN ('budget_lines', 'category_merges')`;

type Logged = Pick<StoredRow, "batch_id" | "tbl" | "key_json" | "before_json" | "after_json">;

const typedIn = (batch: Logged[], groupOf: (key: string) => string) => {
  const lines = batch.filter((r) => r.tbl === "budget_lines");
  if (!batch.some((r) => r.tbl === "category_merges")) return lines.map((r) => groupOf(r.key_json));
  const totals = new Map<string, number>();
  for (const r of lines)
    for (const field of ["planned_cents", "rollover_cents"] as const) {
      const key = `${groupOf(r.key_json)} ${field}`;
      const change =
        Number(parseRecord(r.after_json)?.[field] ?? 0) -
        Number(parseRecord(r.before_json)?.[field] ?? 0);
      totals.set(key, (totals.get(key) ?? 0) + change);
    }
  return lines
    .map((r) => groupOf(r.key_json))
    .filter((group) =>
      ["planned_cents", "rollover_cents"].some((field) => totals.get(`${group} ${field}`)),
    );
};

export const redoSplit = async (db: D1Database, rows: StoredRow[]) => {
  const into = new Map(redoneMerges(rows).map((m) => [m.from, m.into]));
  const sources = new Set(into.keys());
  const ids = new Set([...sources, ...into.values()]);
  const target = (id: string): string => {
    const next = into.get(id);
    return next ? target(next) : id;
  };
  const groupOf = (key: string) => {
    const [month = "", category = ""] = JSON.parse(key) as string[];
    return keyOf(month, target(category));
  };
  const lines = rows.filter((r) => r.tbl === "budget_lines" && ids.has(categoryOf(r.key_json)));
  if (!lines.length) return { ids, typed: lines, moved: new Set(lines) };
  const { results } = await db.prepare(REVERSED).bind(lines[0]?.batch_id).all<Logged>();
  const batches = results.reduce(
    (all, r) => all.set(r.batch_id, [...(all.get(r.batch_id) ?? []), r]),
    new Map<string, Logged[]>(),
  );
  const groups = new Set([...batches.values()].flatMap((b) => typedIn(b, groupOf)));
  const typed = lines.filter((r) => groups.has(groupOf(r.key_json)));
  return { ids, typed, moved: new Set(lines.filter((r) => !typed.includes(r))) };
};

export type RedoSplit = Awaited<ReturnType<typeof redoSplit>>;

const BETWEEN = `SELECT 1 FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
  WHERE r.tbl = 'budget_lines' AND b.id NOT IN (SELECT value FROM json_each(?1))
    AND b.seq > (SELECT MIN(seq) FROM change_batches WHERE id IN (SELECT value FROM json_each(?1)))
    AND b.seq < (SELECT MAX(seq) FROM change_batches WHERE id IN (SELECT value FROM json_each(?1)))
    AND json_extract(r.key_json, '$[1]') IN (SELECT value FROM json_each(?2))`;

export const rewrittenBetween = (batches: StoredRow[][]) => {
  const left = new Map<string, string | null>();
  for (const r of batches.flat().filter((r) => r.tbl === "budget_lines")) {
    if (left.has(r.key_json) && left.get(r.key_json) !== r.before_json) return true;
    left.set(r.key_json, r.after_json);
  }
  return false;
};

export const changedBetween = async (db: D1Database, ids: string[], splits: RedoSplit[]) => {
  const byValue = splits.filter((m) => m.typed.length);
  if (!byValue.length) return false;
  const categories = byValue.flatMap((m) => [...m.ids]);
  const found = await db
    .prepare(BETWEEN)
    .bind(JSON.stringify(ids), JSON.stringify(categories))
    .first();
  return found !== null;
};

export const withMergedLines = async (
  db: D1Database,
  fresh: SeenRow[],
  earlier: Map<string, string | null> = new Map(),
): Promise<SeenRow[]> => {
  const merges = redoneMerges(fresh);
  if (!merges.length) return fresh;
  const ids = new Set(merges.flatMap((m) => [m.from, m.into]));
  const bound = JSON.stringify([...ids]);
  const [stored, names] = await Promise.all([
    db
      .prepare(
        `SELECT month, category_id, ${snapshotSql(tracked("budget_lines"), ["b.month", "b.category_id"])} AS snap
         FROM budget_lines b WHERE category_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(bound)
      .all<{ month: string; category_id: string; snap: string }>(),
    db
      .prepare("SELECT id, name FROM categories WHERE id IN (SELECT value FROM json_each(?))")
      .bind(bound)
      .all<{ id: string; name: string }>(),
  ]);
  const snaps = new Map(stored.results.map((r) => [keyOf(r.month, r.category_id), r.snap]));
  const now = new Map<string, Line>([...snaps].map(([key, snap]) => [key, JSON.parse(snap)]));
  const put = (lines: Map<string, Line>, key: string, json: string | null) => {
    if (json === null) lines.delete(key);
    else lines.set(key, JSON.parse(json) as Line);
  };
  for (const [rowKey, json] of earlier) {
    const key = rowKey.slice("budget_lines".length);
    if (rowKey.startsWith("budget_lines[") && ids.has(categoryOf(key))) put(now, key, json);
  }
  const mine = (r: StoredRow) => r.tbl === "budget_lines" && ids.has(categoryOf(r.key_json));
  const next = new Map(now);
  for (const r of fresh.filter(mine)) put(next, r.key_json, r.before_json);
  for (const { from, into } of merges)
    for (const [key, line] of [...next].filter(([, l]) => l.category_id === from)) {
      const target = keyOf(line.month, into);
      const other = next.get(target);
      next.set(target, {
        month: line.month,
        category_id: into,
        planned_cents: line.planned_cents + (other?.planned_cents ?? 0),
        rollover_cents: line.rollover_cents + (other?.rollover_cents ?? 0),
        source: null,
      });
      next.delete(key);
    }
  const label = new Map(names.results.map((n) => [n.id, n.name]));
  const record = (line: Line | undefined) =>
    line
      ? JSON.stringify({
          month: line.month,
          category_id: line.category_id,
          planned_cents: line.planned_cents,
          rollover_cents: line.rollover_cents,
          source: line.source,
        })
      : null;
  const moved = [...new Set([...now.keys(), ...next.keys()])].flatMap((key) => {
    const [before, after] = [record(next.get(key)), record(now.get(key))];
    if (before === after) return [];
    const [month = "", category = ""] = JSON.parse(key) as string[];
    return [
      {
        batch_id: fresh[0]?.batch_id ?? "",
        tbl: "budget_lines",
        key_json: key,
        before_json: before,
        after_json: after,
        label: label.get(category) ?? null,
        label_date: month,
        seen: snaps.get(key) ?? null,
      },
    ];
  });
  return [...fresh.filter((r) => !mine(r)), ...moved];
};
