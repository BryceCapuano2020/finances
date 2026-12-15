import { saveSavedFilter, saveSavedFilterArgs } from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { accountsOf, nameTaken, reference, resolveMany } from "./refs.ts";

interface FilterArgs {
  id?: string;
  name?: string;
  query?: Record<string, unknown> & { account?: string[]; category?: string[]; tag?: string[] };
}

export const saveSavedFilterTool = commandTool({
  name: "save_saved_filter",
  title: "Save filter",
  description:
    "Creates or edits a saved transaction filter. A new query replaces the old one. Delete one with delete_item.",
  input: saveSavedFilterArgs,
  command: saveSavedFilter,
  example: { name: "Big dinners", query: { category: ["Dining"], min_cents: 5000 } },
  async prepare({ query, ...args }: FilterArgs, ctx) {
    const named = args.name;
    const taken = nameTaken(await ctx.ledger.savedFilters(), named, args.id);
    if (taken) return refuse("invalid_input", `A saved filter named ${taken.name} exists`);
    const id = args.id ?? `manual:${crypto.randomUUID()}`;
    if (!query) return ok({ ...args, id, create: !args.id });
    const { account = [], category = [], tag = [], ...rest } = query;
    const ref = await reference(ctx);
    const [accounts, categories, tags] = [
      resolveMany(accountsOf(ref), account, "account"),
      resolveMany(ref.categories, category, "category"),
      resolveMany(ref.tags ?? [], tag, "tag"),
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
