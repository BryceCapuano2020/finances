import type { Tracked } from "./tracked.ts";

export const snapshotSql = (def: Tracked, keys: string[]) => {
  if (def.tagSet)
    return `json_object('tag_ids', json((SELECT json_group_array(tag_id) FROM (SELECT tag_id FROM transaction_tags WHERE transaction_id = ${keys[0]} ORDER BY tag_id))))`;
  const fields = def.columns.map((c) => `'${c}', t.${c}`).join(", ");
  const where = def.keys.map((k, i) => `t.${k} = ${keys[i]}`).join(" AND ");
  return `(SELECT json_object(${fields}) FROM ${def.table} t WHERE ${where})`;
};

export const storedKeys = (def: Tracked) =>
  def.keys.map((_, i) => `json_extract(change_rows.key_json, '$[${i}]')`);

export const capturedKeys = (def: Tracked) => def.keys.map((_, i) => `k.k${i}`);

export const labelSql = (def: Tracked, keys: string[]) => [
  def.label?.(keys) ?? "NULL",
  def.date?.(keys) ?? "NULL",
  def.amount?.(keys) ?? "NULL",
];
