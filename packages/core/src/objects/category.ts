import type { ObjectDefinition } from "./define.ts";

export const categoryObject = {
  name: "category",
  table: "categories",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    name: { column: "name", kind: "text", maxLength: 100, editable: true },
    group: { column: "grp", kind: "text", maxLength: 100, editable: true },
    kind: {
      column: "kind",
      kind: "enum",
      values: ["income", "expense", "transfer"],
      editable: true,
    },
    variability: {
      column: "variability",
      kind: "enum",
      values: ["fixed", "flexible", "non_monthly"],
      nullable: true,
      editable: true,
    },
    rollover: { column: "rollover", kind: "boolean", editable: true },
    emoji: { column: "emoji", kind: "text", maxLength: 16, editable: true },
    disabled: { column: "disabled", kind: "boolean", editable: true },
    kindFromUser: { column: "kind_from_user", kind: "boolean", editable: false },
  },
} as const satisfies ObjectDefinition;

export const writtenGroup = (group: string, categories: { group: string }[]): string => {
  const wanted = group.trim().toLowerCase();
  return categories.find((c) => c.group.toLowerCase() === wanted)?.group ?? group.trim();
};

export const fitCategory = <
  T extends { kind: string; variability: string | null; rollover: boolean },
>(
  category: T,
) =>
  category.kind === "expense"
    ? { ...category, variability: category.variability ?? ("flexible" as const) }
    : { ...category, variability: null, rollover: false };
