import { type CellEdit, storedFor } from "@finances/core";
import { PlanCell } from "./PlanCell.tsx";

export const EditCell = ({
  edit,
  name,
  shownCents,
  readOnly,
  onPlanned,
  onAmount,
}: {
  edit: CellEdit;
  name: string;
  shownCents: number;
  readOnly: boolean;
  onPlanned: (categoryId: string, cents: number) => unknown;
  onAmount?: (entryId: string, cents: number) => unknown;
}) => {
  const save = (cents: number) =>
    edit.kind === "bill" ? onAmount?.(edit.entryId, cents) : onPlanned(edit.categoryId, cents);
  const stored = edit.kind === "bill" ? edit.priceCents : edit.lineCents;
  return (
    <PlanCell
      name={name}
      cents={stored}
      shownCents={shownCents}
      readOnly={readOnly}
      accepts={(typed) => storedFor(edit, typed) !== null}
      onSave={(typed) => {
        const next = storedFor(edit, typed);
        return next === null ? undefined : save(next);
      }}
      onUndo={() => save(stored)}
    />
  );
};
