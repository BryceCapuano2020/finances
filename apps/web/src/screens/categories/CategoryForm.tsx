import type { Category, Variability } from "@finances/core";
import { useState } from "react";
import { Card } from "../../components/ui.tsx";

const VARIABILITY: { value: Variability | ""; label: string }[] = [
  { value: "", label: "None" },
  { value: "fixed", label: "Fixed" },
  { value: "flexible", label: "Flex" },
  { value: "non_monthly", label: "Non-monthly" },
];

export const CategoryForm = ({
  initial,
  groups,
  onSave,
  onCancel,
}: {
  initial: Category;
  groups: string[];
  onSave: (category: Category) => void;
  onCancel: () => void;
}) => {
  const [draft, setDraft] = useState(initial);
  const valid = draft.name.trim() !== "" && draft.group.trim() !== "";
  const set = <K extends keyof Category>(key: K, value: Category[K]) =>
    setDraft({ ...draft, [key]: value });
  return (
    <Card title={initial.name ? `Edit ${initial.name}` : "New category"}>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave({ ...draft, name: draft.name.trim(), group: draft.group.trim() });
        }}
      >
        <label className="field">
          Name
          <input value={draft.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="field">
          Group
          <input
            list="category-groups"
            value={draft.group}
            onChange={(e) => set("group", e.target.value)}
          />
          <datalist id="category-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <label className="field">
          Type
          <select
            value={draft.kind}
            disabled={Boolean(initial.name)}
            onChange={(e) => set("kind", e.target.value as Category["kind"])}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="transfer">Transfer</option>
          </select>
        </label>
        <label className="field">
          Budget type
          <select
            value={draft.variability ?? ""}
            onChange={(e) => set("variability", (e.target.value || null) as Variability | null)}
          >
            {VARIABILITY.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={draft.rollover}
            onChange={(e) => set("rollover", e.target.checked)}
          />
          Rollover
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={draft.disabled}
            onChange={(e) => set("disabled", e.target.checked)}
          />
          Disabled
        </label>
        <div className="actions">
          <button type="submit" className="btn primary" disabled={!valid}>
            Save
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Card>
  );
};
