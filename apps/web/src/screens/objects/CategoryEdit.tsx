import type { Category } from "@finances/core";
import { useState } from "react";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { useCategoryEdits } from "../../hooks/useCategoryEdits.ts";
import { CategoryForm } from "../categories/CategoryForm.tsx";

export const CategoryEdit = ({
  category,
  onDone,
}: {
  category: Category;
  onDone: (mergedInto?: string) => void;
}) => {
  const { snapshot } = useData();
  const edits = useCategoryEdits();
  const [draft, setDraft] = useState(category);
  const [error, run] = useAction({ exclusive: true });
  const save = async () => {
    if (await run(() => edits.save(draft, false))) onDone();
  };
  return (
    <Drawer label={`Edit ${category.name}`} onClose={() => onDone()}>
      <CategoryForm
        draft={draft}
        categories={snapshot.categories}
        isNew={false}
        title={error ? category.name : undefined}
        onChange={setDraft}
        onSave={save}
        onCancel={() => onDone()}
        onMerge={(intoId) => {
          edits.merge(category, intoId);
          onDone(intoId);
        }}
      />
      <ErrorText message={error} />
    </Drawer>
  );
};
