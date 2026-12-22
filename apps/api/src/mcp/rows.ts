import {
  type ChangeRow,
  displayValue,
  isTombstoneRow,
  type JsonValue,
  visibleRows,
} from "@finances/core";

export const countRecords = (rows: readonly ChangeRow[]) =>
  new Set(rows.filter((r) => !isTombstoneRow(r)).map((r) => `${r.entity}:${r.entityId}`)).size;

export const shownRows = (rows: readonly ChangeRow[]) =>
  visibleRows(rows).map((r) => ({
    entity: r.entity,
    entity_id: r.entityId,
    field: r.field,
    before: displayValue(r.field, r.before as JsonValue),
    after: displayValue(r.field, r.after as JsonValue),
    ...(r.label ? { label: r.label } : {}),
  }));

export const counted = (count: number, word: string) =>
  `${count} ${count === 1 ? word : `${word}s`}`;
