import { normalizeTagName, tagNameProblem } from "@finances/core";
import { iconFor } from "./category-icon.ts";
import { sortCategories } from "./category-order.ts";
import { type Params, prepare, text, type View } from "./context.ts";

export const categoryChoices: View = (context, params: Params = {}) => {
  const { snapshot } = prepare(context, params);
  const current = text(params, "current");
  const marks = params.unmarked !== true;
  const q = (text(params, "text") ?? "").trim().toLowerCase();
  const starts = (name: string) => (name.toLowerCase().startsWith(q) ? 0 : 1);
  const matches = sortCategories(snapshot.categories).filter(
    (c) =>
      (!c.disabled || c.id === current) && (!q || `${c.name} ${c.group}`.toLowerCase().includes(q)),
  );
  if (q) matches.sort((a, b) => starts(a.name) - starts(b.name));
  const rows = matches.map((c) => ({
    id: c.id as string | null,
    name: c.name,
    group: c.group,
    icon: iconFor(snapshot.categories, c.name, c.group) as string | null,
    selected: marks && c.id === current,
  }));
  const none = {
    id: null,
    name: text(params, "unset") ?? "Uncategorized",
    group: "",
    icon: null,
    selected: marks && !current,
  };
  return { rows: q ? rows : [none, ...rows] };
};

export const tagChoices: View = (context, params: Params = {}) => {
  const { snapshot } = prepare(context, params);
  const id = text(params, "id");
  const onRow = new Set(snapshot.transactions.find((t) => t.id === id)?.tagIds ?? []);
  const older = context.older?.find((t) => t.id === id)?.tagIds ?? [];
  for (const tag of older) onRow.add(tag);
  const name = normalizeTagName(text(params, "text") ?? "");
  const query = name.toLowerCase();
  const tags = snapshot.tags ?? [];
  const problem = name ? tagNameProblem(name) : null;
  const exists = tags.some((t) => t.name.toLowerCase() === query);
  return {
    rows: tags
      .filter((t) => t.name.toLowerCase().includes(query))
      .map((t) => ({ id: t.id, name: t.name, selected: onRow.has(t.id) })),
    create: name && !exists && !problem ? name : null,
    problem,
  };
};
