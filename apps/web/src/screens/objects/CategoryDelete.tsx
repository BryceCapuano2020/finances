import type { Category } from "@finances/core";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Select } from "../../components/Select.tsx";
import { mergeTargets } from "../categories/model.ts";

export const CategoryDelete = ({
  category,
  categories,
  onDelete,
  onCancel,
}: {
  category: Category;
  categories: Category[];
  onDelete: (intoId: string) => void;
  onCancel: () => void;
}) => {
  const [into, setInto] = useState("");
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    root.current?.scrollIntoView({ block: "end" });
  }, []);
  const targets = mergeTargets(category, categories).map((c) => ({
    value: c.id,
    label: c.name,
    hint: c.group,
  }));
  return (
    <section
      ref={root}
      className="obj-section obj-delete-step"
      aria-label={`Delete ${category.name}`}
    >
      <h2 className="label">Delete {category.name}</h2>
      <Select label="Move transactions to" value={into} options={targets} onChange={setInto} />
      <div className="actions">
        <Button variant="primary" disabled={into === ""} onClick={() => onDelete(into)}>
          <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
          Delete
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
};
