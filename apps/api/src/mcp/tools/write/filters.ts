import { saveSavedFilter, saveSavedFilterArgs } from "@finances/core";
import { fail, ok } from "../../contract.ts";
import { HOUSEHOLD_RULE, reachesOutside, visibleFilters } from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { accountsOf, filedUnder, nameTaken, reference, resolveMany } from "./refs.ts";

interface FilterArgs {
  id?: string;
  name?: string;
  query?: Record<string, unknown> &
    Partial<Record<"account" | "category" | "tag", string[]>> &
    Partial<Record<"except_account" | "except_category" | "except_tag", string[]>>;
}

const keeping = (items: { id: string; name: string }[], held: string[] = []) => [
  ...items,
  ...held.filter((id) => !items.some((i) => i.id === id)).map((id) => ({ id, name: id })),
];

export const saveSavedFilterTool = commandTool({
  name: "save_saved_filter",
  title: "Save filter",
  description:
    "Creates or edits a saved filter. A new query replaces the old one. Delete with delete_item.",
  input: saveSavedFilterArgs,
  command: saveSavedFilter,
  example: { name: "Big dinners", query: { category: ["Dining"], min_cents: 5000 } },
  async prepare({ query, ...args }: FilterArgs, ctx) {
    const filters = await ctx.ledger.savedFilters();
    const held = filters.find((f) => f.id === args.id)?.query;
    if (args.id && !visibleFilters(ctx, filters).some((f) => f.id === args.id))
      return refuse("not_found", "saved filter not found");
    const reaches = [...(held?.accountIds ?? []), ...(held?.exceptAccountIds ?? [])];
    if (reachesOutside(ctx, reaches)) return fail(HOUSEHOLD_RULE);
    const taken = nameTaken(visibleFilters(ctx, filters), args.name, args.id);
    if (taken) return refuse("invalid_input", `A saved filter named ${taken.name} exists`);
    const id = args.id ?? `manual:${crypto.randomUUID()}`;
    if (!query) return ok({ ...args, id, create: !args.id });
    const ref = await reference(ctx);
    const lists = [
      { key: "account", items: accountsOf(ref), held: held?.accountIds, what: "account" },
      {
        key: "category",
        items: filedUnder(ref.categories),
        held: held?.categoryIds,
        what: "category",
      },
      { key: "tag", items: ref.tags ?? [], held: held?.tagIds, what: "tag" },
      {
        key: "except_account",
        items: accountsOf(ref),
        held: held?.exceptAccountIds,
        what: "account",
      },
      {
        key: "except_category",
        items: filedUnder(ref.categories),
        held: held?.exceptCategoryIds,
        what: "category",
      },
      { key: "except_tag", items: ref.tags ?? [], held: held?.exceptTagIds, what: "tag" },
    ] as const;
    const named: Record<string, unknown> = { ...query };
    for (const { key, items, held: kept, what } of lists) {
      const asked = query[key];
      delete named[key];
      if (!asked?.length) continue;
      const found = resolveMany(keeping(items, kept), asked, what);
      if (!found.ok) return found;
      named[`${key}_ids`] = found.value;
    }
    return ok({ ...args, id, create: !args.id, query: named });
  },
  summary: (args) => (args.id ? "Edited a saved filter" : "Created a saved filter"),
});
