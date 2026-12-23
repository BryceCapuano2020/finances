import { text } from "../input.ts";
import type { View } from "./context.ts";
import { categoryRef } from "./rows.ts";

export const category: View = ({ snapshot }, params) => {
  const id = text(params, "id");
  return { category: categoryRef(snapshot.categories.find((c) => c.id === id)) };
};
