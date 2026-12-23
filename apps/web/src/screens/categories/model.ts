import { type Category, fitCategory } from "@finances/core";
import { sortCategories } from "@finances/views/category-order";

export { duplicateOf, mergeTargets, settleDraft } from "@finances/views/categories/model";
export { sortCategories };

export const fitKind = (draft: Category): Category => fitCategory(draft);

export const isDirty = (saved: Category, draft: Category): boolean =>
  JSON.stringify(saved) !== JSON.stringify(draft);

export { countTransactions } from "@finances/core";
