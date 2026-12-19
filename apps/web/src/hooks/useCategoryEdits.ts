import type { Category } from "@finances/core";
import { patchJson, postJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { saveCategory } from "../lib/edits.ts";
import { mergeWithUndo } from "../lib/mergeWithUndo.ts";
import { fitKind, settleDraft } from "../screens/categories/model.ts";

export const useCategoryEdits = () => {
  const data = useData();
  const { snapshot, editSnapshot, refresh } = data;
  const toast = useToast();

  const put = (category: Category) => {
    const { id, ...body } = category;
    return editSnapshot(
      (s) => saveCategory(s, category),
      () => patchJson(`/api/categories/${id}`, body),
    );
  };

  const save = async (draft: Category, creating: boolean): Promise<Category> => {
    const category = settleDraft(fitKind(draft), snapshot.categories);
    const before = snapshot.categories.find((c) => c.id === category.id);
    if (creating) {
      const { id: _, ...body } = category;
      await editSnapshot(
        (s) => saveCategory(s, category),
        () => postJson("/api/categories", body),
      );
      await refresh();
      return category;
    }
    await put(category);
    if (before) toast.show(`Saved ${category.name}`, { label: "Undo", run: () => put(before) });
    return category;
  };

  const merge = (from: Category, intoId: string, verb = "Merged"): (() => void) => {
    const into = snapshot.categories.find((c) => c.id === intoId);
    if (!into) return () => {};
    const label = verb === "Merged" ? undefined : `${verb} ${from.name}`;
    const id = mergeWithUndo(data, toast, from, into, label);
    return () => toast.dismiss(id);
  };

  return { save, merge };
};
