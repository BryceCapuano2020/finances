import type { Category, Variability } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Select } from "../../components/Select.tsx";
import { useLocation } from "../../router.ts";
import { GroupField } from "./GroupField.tsx";
import { duplicateOf, fitKind, mergeTargets } from "./model.ts";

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
  <label className="switch" data-focus={label.toLowerCase()}>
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
  title = draft.name,
  onChange,
  onSave,
  onCancel,
  onMerge,
}: {
  draft: Category;
  categories: Category[];
  isNew: boolean;
  title?: string | undefined;
  onChange: (draft: Category) => void;
  onSave: () => void;
  onCancel: () => void;
  onMerge: (intoId: string) => void;
}) => {
  const name = useRef<HTMLInputElement>(null);
  const [mergeInto, setMergeInto] = useState("");
  const ownFocus = useRef(useLocation().params.has("focus"));
  // A ?focus= control (the palette's hide and merge) picks its own target.
  useEffect(() => {
    if (!ownFocus.current) name.current?.focus();
  }, []);
  const taken = duplicateOf(draft, categories);
  const valid = draft.name.trim() !== "" && draft.group.trim() !== "" && taken === null;
  const set = <K extends keyof Category>(key: K, value: Category[K]) =>
    onChange({ ...draft, [key]: value });
  const groups = [...new Set(categories.map((c) => c.group))];
  const targets = mergeTargets(draft, categories).map((c) => ({
    value: c.id,
    label: c.name,
    hint: c.group,
  }));

  return (
    <>
      <h2>{isNew ? "New category" : title || "Category"}</h2>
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
            aria-invalid={taken !== null}
            aria-describedby={taken === null ? undefined : "category-taken"}
            onChange={(e) => set("name", e.target.value)}
          />
        </label>
        {taken === null ? null : (
          <p id="category-taken" className="small muted" role="alert">
            Already in {taken}
          </p>
        )}
        <GroupField
          value={draft.group}
          groups={groups}
          maxLength={MAX_NAME}
          onChange={(group) => set("group", group)}
        />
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
      {isNew || targets.length === 0 ? null : (
        <div className="category-merge" data-focus="merge">
          <Select label="Merge into" value={mergeInto} options={targets} onChange={setMergeInto} />
          <Button disabled={mergeInto === ""} onClick={() => onMerge(mergeInto)}>
            Merge
          </Button>
        </div>
      )}
    </>
  );
};
