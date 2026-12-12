import type { Category, Variability } from "@finances/core";
import { useState } from "react";
import { Select } from "../../components/Select.tsx";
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
        <Select
          label="Type"
          value={draft.kind}
          disabled={Boolean(initial.name)}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
            { value: "transfer", label: "Transfer" },
          ]}
          onChange={(v) => set("kind", v as Category["kind"])}
        />
        <Select
          label="Budget type"
          value={draft.variability ?? ""}
          options={VARIABILITY.map((v) => ({ value: v.value, label: v.label }))}
          onChange={(v) => set("variability", (v || null) as Variability | null)}
        />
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
