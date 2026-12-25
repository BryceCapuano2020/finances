import type { Category } from "@finances/core";
import { filterCategories } from "../../lib/merchant.ts";
import { Picker } from "./Picker.tsx";

export const CategoryPicker = ({
  categories,
  onPick,
  onClose,
}: {
  categories: Category[];
  onPick: (category: Category) => void;
  onClose: () => void;
}) => (
  <Picker
    dialog="Pick a category"
    field="Category"
    list="Categories"
    optionsFor={(text) =>
      filterCategories(categories, text).map((c) => ({
        id: c.id,
        name: c.name,
        hint: c.group,
        category: c,
      }))
    }
    onPick={(o) => onPick(o.category)}
    onClose={onClose}
  />
);
