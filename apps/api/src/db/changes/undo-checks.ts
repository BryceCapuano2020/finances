import { parseRecord, type StoredRow } from "./read.ts";

type Merges = Map<string, string>;

const SINCE = `SELECT r.key_json, r.before_json, b.seq FROM change_rows r
  JOIN change_batches b ON b.id = r.batch_id
  WHERE r.tbl = 'category_merges' AND b.seq >= ?1 ORDER BY b.seq DESC`;

const MOVED = `SELECT 1 FROM change_rows m
  JOIN change_batches b ON b.id = m.batch_id
  JOIN change_rows l ON l.batch_id = m.batch_id
  WHERE m.tbl = 'category_merges' AND m.key_json = json_array(?1) AND m.after_json IS NOT NULL
    AND b.seq < ?3 AND l.tbl = 'budget_lines' AND l.key_json = json_array(?2, ?1)
    AND (json_extract(l.before_json, '$.planned_cents') <> 0
      OR json_extract(l.before_json, '$.rollover_cents') <> 0)`;

const SEQS = "SELECT id, seq FROM change_batches WHERE id IN (SELECT value FROM json_each(?))";

const HELD = `SELECT json_extract(c.before_json, '$.name') AS name FROM change_rows m
  LEFT JOIN change_rows c
    ON c.batch_id = m.batch_id AND c.tbl = 'categories' AND c.key_json = m.key_json
  WHERE m.tbl = 'category_merges' AND m.after_json IS NOT NULL AND m.batch_id = (
    SELECT b.id FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
    WHERE r.tbl = 'budget_lines' AND r.key_json = ?1 AND b.id NOT IN (SELECT value FROM json_each(?2))
      AND b.seq > (SELECT MIN(seq) FROM change_batches WHERE id IN (SELECT value FROM json_each(?3)))
    ORDER BY b.seq DESC LIMIT 1)`;

export const heldByMerge = async (
  db: D1Database,
  skipped: StoredRow[],
  undoing: string[],
  after: string[] = undoing,
) => {
  for (const row of skipped.filter((r) => r.tbl === "budget_lines")) {
    const held = await db
      .prepare(HELD)
      .bind(row.key_json, JSON.stringify(undoing), JSON.stringify(after))
      .first<{ name: string | null }>();
    if (held) return `Undo the merge of ${held.name ?? "a deleted category"} first`;
  }
  return null;
};

export const BROKEN =
  "Another change to the same amount came between these. Undo them one at a time";

const WRITER = `SELECT r.before_json, b.seq, b.undone_by IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM change_rows u
    WHERE u.batch_id = b.undone_by AND u.tbl = r.tbl AND u.key_json = r.key_json) AS passed_over
  FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
  WHERE r.tbl = 'budget_lines' AND r.key_json = ?1
    AND b.seq < COALESCE(?2, (SELECT seq FROM change_batches WHERE id = ?3))
  ORDER BY b.seq DESC LIMIT 1`;

export const inForce = <T extends StoredRow>(db: D1Database, rows: T[]) =>
  Promise.all(
    rows.map(async (row) => {
      if (row.tbl !== "budget_lines") return row;
      let { before_json } = row;
      let seq: number | null = null;
      for (;;) {
        const writer: { before_json: string | null; seq: number; passed_over: number } | null =
          await db.prepare(WRITER).bind(row.key_json, seq, row.batch_id).first();
        if (!writer?.passed_over) return { ...row, before_json };
        ({ before_json, seq } = writer);
      }
    }),
  );

const HISTORY = `SELECT r.batch_id, r.key_json, r.before_json, r.after_json,
    (WITH RECURSIVE chain(id) AS (
      SELECT b.undoes
      UNION ALL SELECT c.undoes FROM change_batches c JOIN chain ON c.id = chain.id
    ) SELECT COUNT(id) FROM chain) AS depth
  FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
  WHERE r.tbl = 'budget_lines' AND r.key_json IN (SELECT value FROM json_each(?1))
  ORDER BY b.seq`;

type Write = Pick<StoredRow, "batch_id" | "key_json" | "before_json" | "after_json"> & {
  depth: number;
};

const amounts = (json: string | null) => {
  const line = parseRecord(json);
  return line ? `${line.planned_cents} ${line.rollover_cents}` : "";
};

const takenBy = (writes: Write[], own: Set<string>, undoing: Set<string>) => {
  const values = [{ amount: amounts(writes[0]?.before_json ?? null), mine: true }];
  const reversed: (typeof values)[] = [];
  let ownValue: (typeof values)[number] | undefined;
  for (const w of writes) {
    const amount = amounts(w.after_json);
    const undo = w.depth % 2 === 1;
    const earlier = undo ? values.slice(0, -1).findLastIndex((v) => v.amount === amount) : -1;
    if (earlier >= 0) reversed.push(values.splice(earlier + 1));
    else if (!undo && w.depth > 0 && reversed.at(-1)?.at(-1)?.amount === amount)
      values.push(...(reversed.pop() ?? []));
    else {
      values.push({ amount, mine: undoing.has(w.batch_id) });
      reversed.length = 0;
    }
    if (own.has(w.batch_id)) ownValue ??= values.at(-1);
  }
  const since = ownValue ? values.indexOf(ownValue) : -1;
  return since < 0 || values.slice(since + 1).some((v) => !v.mine);
};

export const writtenSince = async (
  db: D1Database,
  rows: StoredRow[],
  undoing: string[],
  own: string[] = undoing,
) => {
  const keys = rows.filter((r) => r.tbl === "budget_lines").map((r) => r.key_json);
  const { results } = await db.prepare(HISTORY).bind(JSON.stringify(keys)).all<Write>();
  const writes = results.reduce(
    (all, w) => all.set(w.key_json, [...(all.get(w.key_json) ?? []), w]),
    new Map<string, Write[]>(),
  );
  const [mine, together] = [new Set(own), new Set(undoing)];
  const taken = new Set(
    [...writes].filter(([, w]) => takenBy(w, mine, together)).map(([key]) => key),
  );
  return (r: StoredRow) => r.tbl === "budget_lines" && taken.has(r.key_json);
};

const put = (merges: Merges, key: string, json: string | null | undefined) => {
  const [from = ""] = JSON.parse(key) as string[];
  const into = parseRecord(json ?? null)?.into_id;
  if (into) merges.set(from, String(into));
  else merges.delete(from);
};

const feeds = (merges: Merges, from: string, into: string): boolean => {
  const next = merges.get(from);
  return next !== undefined && (next === into || feeds(merges, next, into));
};

const restored = (r: StoredRow) => r.tbl === "budget_lines" && r.before_json !== null;

export const undoneMerge = async (
  db: D1Database,
  fresh: StoredRow[],
  overlay: Map<string, string | null> = new Map(),
) => {
  const lines = fresh.filter(restored);
  if (!lines.length) return null;
  const { results: batches } = await db
    .prepare(SEQS)
    .bind(JSON.stringify([...new Set(lines.map((r) => r.batch_id))]))
    .all<{ id: string; seq: number }>();
  const seqOf = new Map(batches.map((b) => [b.id, b.seq]));
  const [{ results: table }, { results: since }] = await Promise.all([
    db.prepare("SELECT from_id, into_id FROM category_merges").all<{
      from_id: string;
      into_id: string;
    }>(),
    db
      .prepare(SINCE)
      .bind(Math.min(...seqOf.values()))
      .all<{ key_json: string; before_json: string | null; seq: number }>(),
  ]);
  const current: Merges = new Map(table.map((m) => [m.from_id, m.into_id]));
  const after: Merges = new Map(current);
  for (const [rowKey, json] of overlay)
    if (rowKey.startsWith("category_merges["))
      put(after, rowKey.slice("category_merges".length), json);
  for (const r of fresh) if (r.tbl === "category_merges") put(after, r.key_json, r.before_json);
  for (const line of lines) {
    const seq = seqOf.get(line.batch_id) ?? 0;
    const then: Merges = new Map(current);
    for (const change of since)
      if (change.seq >= seq) put(then, change.key_json, change.before_json);
    const [month = "", into = ""] = JSON.parse(line.key_json) as string[];
    for (const from of then.keys()) {
      if (!feeds(then, from, into) || feeds(after, from, into)) continue;
      if (await db.prepare(MOVED).bind(from, month, seq).first()) return { from, into };
    }
  }
  return null;
};

export const mergeFirst = async (db: D1Database, merge: { from: string }) => {
  const found = await db
    .prepare("SELECT name FROM categories WHERE id = ?")
    .bind(merge.from)
    .first<{ name: string }>();
  return `Redo the merge of ${found?.name ?? "a deleted category"} first`;
};
