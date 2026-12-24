import type { View } from "../context.ts";
import { categoryEditor } from "./editor.ts";
import { categoryList } from "./list.ts";

export const categoryViews: Record<string, View> = {
  categories: categoryList,
  categoryEditor,
};
