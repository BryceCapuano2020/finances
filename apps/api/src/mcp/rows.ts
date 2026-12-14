import type { ChangeRow, JsonValue } from "@finances/core";

const INTERNAL = new Set(["transaction_id", "category_override"]);

export const countRecords = (rows: readonly ChangeRow[]) =>
  new Set(rows.map((r) => `${r.entity}:${r.entityId}`)).size;

export const shownRows = (rows: readonly ChangeRow[]) =>
  rows
    .filter((r) => !(r.entity === "transaction" && INTERNAL.has(r.field)))
    .map((r) => ({
      entity: r.entity,
      entity_id: r.entityId,
      field: r.field,
      before: r.before as JsonValue,
      after: r.after as JsonValue,
      ...(r.label ? { label: r.label } : {}),
    }));

export const counted = (count: number, word: string) =>
  `${count} ${count === 1 ? word : `${word}s`}`;
