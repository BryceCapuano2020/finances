import {
  addMonths,
  type BudgetLine,
  closestNames,
  decide,
  decideArgs,
  deleteItem,
  deleteItemArgs,
  type PlanLine,
  saveCategory,
  saveCategoryArgs,
  saveGoal,
  saveGoalArgs,
  saveTag,
  saveTagArgs,
  setPlan,
  setPlanArgs,
  setPreferences,
  setPreferencesArgs,
  updateAccount,
  updateAccountArgs,
} from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, nameTaken, reference, resolveMany, resolveOne } from "./refs.ts";

type Input<C> = C extends { plan(rows: never, input: infer I, now: string): unknown } ? I : never;

const created = <A extends { id?: string }>(args: A) => ({
  ...args,
  id: args.id ?? `manual:${crypto.randomUUID()}`,
  create: !args.id,
});

const withLastMonth = (lines: PlanLine[], budget: BudgetLine[], month: string) => {
  if (budget.some((b) => b.month === month)) return lines;
  const given = new Set(lines.map((l) => l.category));
  const copied = budget
    .filter((b) => b.month === addMonths(month, -1) && !given.has(b.categoryId))
    .map((b) => ({ category: b.categoryId, planned_cents: b.plannedCents }));
  return [...lines, ...copied];
};

type PlanArgs = Input<typeof setPlan>;

export const setPlanTool = commandTool<PlanArgs, PlanArgs>({
  name: "set_plan",
  title: "Set plan",
  description:
    "Sets planned amounts for a month by category, the savings target, sinking funds and the categories left off the plan, or copies last month's plan.",
  input: setPlanArgs,
  command: setPlan,
  async prepare(args, ctx) {
    const ref = await reference(ctx);
    const lines = resolveMany(
      ref.categories,
      (args.lines ?? []).map((l) => l.category),
      "category",
    );
    const funds = resolveMany(
      ref.categories,
      (args.sinking_funds ?? []).map((f) => f.category),
      "category",
    );
    const off = resolveMany(ref.categories, args.off_category_ids ?? [], "category");
    if (!lines.ok) return lines;
    if (!funds.ok) return funds;
    if (!off.ok) return off;
    const named = (args.lines ?? []).map((l, i) => ({ ...l, category: lines.value[i] as string }));
    const { copy_last_month: copy, ...rest } = args;
    return ok({
      ...rest,
      ...(args.lines || copy
        ? { lines: copy ? withLastMonth(named, ref.budget, args.month) : named }
        : {}),
      ...(args.off_category_ids ? { off_category_ids: off.value } : {}),
      ...(args.sinking_funds
        ? {
            sinking_funds: args.sinking_funds.map((f, i) => ({
              ...f,
              category: funds.value[i] as string,
            })),
          }
        : {}),
    });
  },
  summary: ({ month }, rows) => `Changed ${counted(rows, "plan row")} for ${month}`,
});

export const saveCategoryTool = commandTool({
  name: "save_category",
  title: "Save category",
  description: "Creates, renames, regroups or disables a category.",
  input: saveCategoryArgs,
  command: saveCategory,
  async prepare(args: { id?: string; name?: string }, ctx) {
    const taken = nameTaken((await reference(ctx)).categories, args.name, args.id);
    return taken
      ? refuse("invalid_input", `A category named ${taken.name} exists`)
      : ok(created(args));
  },
  summary: (args) => (args.id ? "Edited a category" : "Created a category"),
});

export const saveTagTool = commandTool({
  name: "save_tag",
  title: "Save tag",
  description: "Creates or renames a tag.",
  input: saveTagArgs,
  command: saveTag,
  async prepare(args: { id?: string; name: string }, ctx) {
    const taken = nameTaken((await reference(ctx)).tags ?? [], args.name, args.id);
    return taken ? refuse("invalid_input", `A tag named ${taken.name} exists`) : ok(created(args));
  },
  summary: (args) => (args.id ? "Renamed a tag" : "Created a tag"),
});

export const saveGoalTool = commandTool({
  name: "save_goal",
  title: "Save goal",
  description: "Creates or edits a savings goal and the accounts that fund it.",
  input: saveGoalArgs,
  command: saveGoal,
  async prepare(args: { id?: string; account_ids?: string[] }, ctx) {
    if (!args.account_ids) return ok(created(args));
    const accounts = resolveMany(accountsOf(await reference(ctx)), args.account_ids, "account");
    return accounts.ok ? ok(created({ ...args, account_ids: accounts.value })) : accounts;
  },
  summary: (args) => (args.id ? "Edited a goal" : "Created a goal"),
});

export const updateAccountTool = commandTool({
  name: "update_account",
  title: "Update account",
  description:
    "Sets an account's display name, hides it, or keeps it by statement with source manual once its bank feed has ended.",
  input: updateAccountArgs,
  command: updateAccount,
  async prepare(
    args: { account: string; name?: string | null; hidden?: boolean; source?: "manual" },
    ctx,
  ) {
    const account = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!account.ok) return account;
    const feed = args.source ? { feed_ended: await ctx.ledger.feedEnded(account.value) } : {};
    return ok({ ...args, ...feed, account: account.value });
  },
  summary: (args) => (args.source ? "Kept an account by statement" : "Updated an account"),
});

const unknownKey = (keys: string[], key: string, what: string) =>
  keys.includes(key)
    ? null
    : refuse("not_found", `No ${what} with key ${key}`, {
        fix:
          what === "insight"
            ? "Use a key from get_overview"
            : "Use a stream_key from get_recurring",
        closest: closestNames(
          key.toLowerCase(),
          keys.map((k) => ({ id: k, name: k })),
        ),
      });

export const decideTool = commandTool({
  name: "decide",
  title: "Decide",
  description: "Keeps or dismisses a recurring charge, or dismisses an insight.",
  input: decideArgs,
  command: decide,
  async prepare(args: Input<typeof decide>, ctx) {
    if (args.recurring) {
      const snapshot = await reference(ctx);
      const decided = await ctx.ledger.recurringDecisions();
      const keys = [...snapshot.recurring.map((r) => r.id), ...decided.map((d) => d.streamKey)];
      const missing = unknownKey(keys, args.recurring.stream_key, "recurring charge");
      if (missing) return missing;
    }
    if (args.insight) {
      const keys = (await ctx.ledger.insights()).map((i) => i.key);
      const missing = unknownKey(keys, args.insight.key, "insight");
      if (missing) return missing;
    }
    return ok(args);
  },
  summary: (args) =>
    args.recurring
      ? `Marked a recurring charge ${args.recurring.decision}`
      : "Dismissed an insight",
});

export const deleteItemTool = commandTool({
  name: "delete_item",
  title: "Delete item",
  description: "Deletes a rule, goal, tag or saved filter. Undo restores it.",
  input: deleteItemArgs,
  command: deleteItem,
  async prepare(args: Input<typeof deleteItem>, ctx) {
    if (args.kind !== "tag") return ok(args);
    const tagged = await ctx.ledger.transactions({ tagIds: [args.id], limit: 10_000 });
    return ok({ ...args, tagged: tagged.map((t) => t.id) });
  },
  summary: ({ kind }) => `Deleted a ${kind.replace("_", " ")}`,
});

export const setPreferencesTool = commandTool({
  name: "set_preferences",
  title: "Set preferences",
  description:
    "Changes display and planning preferences. get_reference lists them with their allowed values.",
  input: setPreferencesArgs,
  command: setPreferences,
  prepare: async (args: Input<typeof setPreferences>) =>
    Object.keys(args.values ?? {}).length
      ? ok(args)
      : refuse("invalid_input", "values must set at least one preference"),
  summary: (_, rows) => `Changed ${counted(rows, "preference")}`,
});
