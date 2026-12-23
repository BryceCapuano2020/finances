import { type Category, editNeedsReread, editWithEvidence, fitCategory } from "@finances/core";
import { mergeCategoryInto } from "@finances/views/categories/merge";
import { blankCategory, duplicateOf, settleDraft } from "@finances/views/categories/model";
import { type Change, request, serverId } from "./change.ts";
import type { Makers } from "./edits.ts";
import { flag, type Input, text } from "./input.ts";
import type { Apply, World } from "./world.ts";

const found = ({ snapshot }: World, id: string): Category => {
  const category = snapshot.categories.find((c) => c.id === id);
  if (!category) throw new Error("Category not found");
  return category;
};

const upsert =
  (category: Category, replacing = category.id): Apply =>
  (s) => ({
    ...s,
    categories: s.categories.some((c) => c.id === replacing)
      ? s.categories.map((c) => (c.id === replacing ? category : c))
      : [...s.categories, category],
  });

const put = (world: World, category: Category): Change => {
  const { id, ...body } = category;
  return {
    label: null,
    apply: upsert(category),
    requests: [request("PATCH", `api/categories/${id}`, body)],
    reread: editNeedsReread(world.snapshot),
  };
};

const create = (category: Category): Change => {
  const { id: localId, ...body } = category;
  return {
    label: null,
    apply: upsert(category),
    requests: [request("POST", "api/categories", body)],
    reread: true,
    settle: ([reply]) => upsert({ ...category, id: serverId(reply, localId) }, localId),
  };
};

const draftOf = (start: Category, input: Input): Category => ({
  ...start,
  name: text(input, "name"),
  group: text(input, "group"),
  kind: text(input, "kind") as Category["kind"],
  variability: text(input, "variability") as Category["variability"],
  rollover: flag(input, "rollover"),
  disabled: flag(input, "hidden"),
});

export const categoryMakers: Makers = {
  saveCategory: ({ world, localId }, input) => {
    const { categories } = world.snapshot;
    const before = input.id == null ? undefined : found(world, text(input, "id"));
    const draft = fitCategory(draftOf(before ?? blankCategory(localId), input));
    const category = settleDraft(draft, categories);
    if (!category.name) throw new Error("Name the category");
    if (!category.group) throw new Error("Name the group");
    const taken = duplicateOf(category, categories);
    if (taken !== null) throw new Error(`Already in ${taken}`);
    if (!before) return create(category);
    return {
      ...put(world, category),
      label: `Saved ${category.name}`,
      undo: (_, now) => put(now, before),
    };
  },
  hideCategory: ({ world }, input) => {
    const { id, name } = found(world, text(input, "id"));
    const set = (disabled: boolean): Change => ({
      label: null,
      apply: (s) => ({
        ...s,
        categories: s.categories.map((c) => (c.id === id ? { ...c, disabled } : c)),
      }),
      requests: [request("PATCH", `api/categories/${id}`, { disabled })],
      reread: editNeedsReread(world.snapshot),
    });
    const hidden = flag(input, "hidden");
    return {
      ...set(hidden),
      label: `${name} ${hidden ? "hidden" : "shown"}`,
      undo: () => set(!hidden),
    };
  },
  mergeCategory: ({ world }, input) => {
    const from = found(world, text(input, "id"));
    const into = found(world, text(input, "intoId"));
    if (from.id === into.id) throw new Error("A category cannot merge into itself");
    if (from.kind !== into.kind) throw new Error("Categories must be the same type");
    return {
      label: `Merged ${from.name} into ${into.name}`,
      apply: (s) => editWithEvidence(s, (all) => mergeCategoryInto(all, from.id, into.id)),
      requests: [request("POST", `api/categories/${from.id}/merge`, { intoId: into.id })],
      reread: editNeedsReread(world.snapshot),
    };
  },
};
