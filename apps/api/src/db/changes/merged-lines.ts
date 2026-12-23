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

export const withoutMovedLines = (rows: StoredRow[]) =>
  redoneMerges(rows).length ? rows.filter((r) => r.tbl !== "budget_lines") : rows;

const keyOf = (month: string, category: string) => JSON.stringify([month, category]);

const categoryOf = (key: string) => (JSON.parse(key) as string[])[1] ?? "";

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
