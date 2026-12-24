import { saveSavedFilter, saveSavedFilterArgs } from "@finances/core";
import { fail, ok } from "../../contract.ts";
import { HOUSEHOLD_RULE, reachesOutside, visibleFilters } from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { accountsOf, nameTaken, reference, resolveMany } from "./refs.ts";

interface FilterArgs {
  id?: string;
  name?: string;
  query?: Record<string, unknown> & { account?: string[]; category?: string[]; tag?: string[] };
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
    if (reachesOutside(ctx, held?.accountIds)) return fail(HOUSEHOLD_RULE);
    const taken = nameTaken(visibleFilters(ctx, filters), args.name, args.id);
    if (taken) return refuse("invalid_input", `A saved filter named ${taken.name} exists`);
    const id = args.id ?? `manual:${crypto.randomUUID()}`;
    if (!query) return ok({ ...args, id, create: !args.id });
    const { account = [], category = [], tag = [], ...rest } = query;
    const ref = await reference(ctx);
    const [accounts, categories, tags] = [
      resolveMany(keeping(accountsOf(ref), held?.accountIds), account, "account"),
      resolveMany(keeping(ref.categories, held?.categoryIds), category, "category"),
      resolveMany(keeping(ref.tags ?? [], held?.tagIds), tag, "tag"),
    ];
    if (!accounts.ok) return accounts;
    if (!categories.ok) return categories;
    if (!tags.ok) return tags;
    return ok({
      ...args,
      id,
      create: !args.id,
      query: {
        ...rest,
        ...(account.length ? { account_ids: accounts.value } : {}),
        ...(category.length ? { category_ids: categories.value } : {}),
        ...(tag.length ? { tag_ids: tags.value } : {}),
      },
    });
  },
  summary: (args) => (args.id ? "Edited a saved filter" : "Created a saved filter"),
});
