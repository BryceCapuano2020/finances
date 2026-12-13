import type { Category, Variability } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Select } from "../../components/Select.tsx";
import { duplicateOf, fitKind } from "./model.ts";

const VARIABILITY: { value: Variability; label: string }[] = [
  { value: "fixed", label: "Fixed" },
  { value: "flexible", label: "Flex" },
  { value: "non_monthly", label: "Non-monthly" },
];

const MAX_NAME = 40;

const Toggle = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label className="switch">
    <input
      type="checkbox"
      role="switch"
      aria-checked={checked}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span className="switch-track" aria-hidden="true" />
    {label}
  </label>
);

export const CategoryForm = ({
  draft,
  categories,
  isNew,
  onChange,
  onSave,
  onCancel,
  onMerge,
}: {
  draft: Category;
  categories: Category[];
  isNew: boolean;
  onChange: (draft: Category) => void;
  onSave: () => void;
  onCancel: () => void;
  onMerge: (intoId: string) => void;
}) => {
  const name = useRef<HTMLInputElement>(null);
  const [mergeInto, setMergeInto] = useState("");
  useEffect(() => name.current?.focus(), []);
  const taken = duplicateOf(draft, categories);
  const valid = draft.name.trim() !== "" && draft.group.trim() !== "" && taken === null;
  const set = <K extends keyof Category>(key: K, value: Category[K]) =>
    onChange({ ...draft, [key]: value });
  const groups = [...new Set(categories.map((c) => c.group))];
  const targets = categories
    .filter((c) => c.id !== draft.id)
    .map((c) => ({ value: c.id, label: c.name, hint: c.group }));

  return (
    <>
      <h2>{isNew ? "New category" : draft.name || "Category"}</h2>
      <form
        className="category-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave();
        }}
      >
        <label className="field">
          Name
          <input
            ref={name}
            value={draft.name}
            maxLength={MAX_NAME}
            onChange={(e) => set("name", e.target.value)}
          />
        </label>
        <label className="field">
          Group
          <input
            list="category-groups"
            value={draft.group}
            maxLength={MAX_NAME}
            onChange={(e) => set("group", e.target.value)}
          />
          <datalist id="category-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        {taken === null ? null : (
          <p className="small muted" role="alert">
            Already in {taken}
          </p>
        )}
        <Select
          label="Type"
          value={draft.kind}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
            { value: "transfer", label: "Transfer" },
          ]}
          onChange={(v) => onChange(fitKind({ ...draft, kind: v as Category["kind"] }))}
        />
        {draft.kind === "expense" ? (
          <Select
            label="Budget type"
            value={draft.variability ?? "flexible"}
            options={VARIABILITY}
            onChange={(v) => set("variability", v as Variability)}
          />
        ) : null}
        <div className="category-toggles">
          {draft.kind === "expense" ? (
            <Toggle
              label="Rollover"
              checked={draft.rollover}
              onChange={(on) => set("rollover", on)}
            />
          ) : null}
          <Toggle label="Hide" checked={draft.disabled} onChange={(on) => set("disabled", on)} />
        </div>
        <div className="actions">
          <Button type="submit" variant="primary" disabled={!valid}>
            Save
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
      {isNew ? null : (
        <div className="category-merge">
          <Select label="Merge into" value={mergeInto} options={targets} onChange={setMergeInto} />
          <Button disabled={mergeInto === ""} onClick={() => onMerge(mergeInto)}>
            Merge
          </Button>
        </div>
      )}
    </>
  );
};
