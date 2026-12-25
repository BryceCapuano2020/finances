import { type ChangeEntity, type ChangeRecord, type ChangeRow, WHOLE_RECORD } from "./types.ts";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const changedFields = (before: ChangeRecord | null, after: ChangeRecord | null) => {
  const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return fields.filter((f) => !before || !after || !same(before[f] ?? null, after[f] ?? null));
};

export const fieldRows = (
  entity: ChangeEntity,
  entityId: string,
  before: ChangeRecord | null,
  after: ChangeRecord | null,
  partial = false,
): ChangeRow[] => {
  if (!partial && (!before || !after))
    return [{ entity, entityId, field: WHOLE_RECORD, before, after }];
  const fields = changedFields(before ?? {}, after ?? {});
  return fields
    .filter((f) => !(entity === "transaction" && f === "bank_merchant"))
    .map((field) => ({
      entity,
      entityId,
      field,
      before: before?.[field] ?? null,
      after: after?.[field] ?? null,
    }));
};

export const isStale = (
  before: ChangeRecord | null,
  after: ChangeRecord | null,
  current: ChangeRecord | null,
) => {
  if (!after || !current) return !after !== !current;
  return changedFields(before, after).some((f) => !same(current[f] ?? null, after[f] ?? null));
};
