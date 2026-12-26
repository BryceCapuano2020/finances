import {
  addMonths,
  type BudgetLine,
  billMarks,
  type Command,
  closestNames,
  closingWorth,
  correctBalance,
  createAccount,
  createAccountArgs,
  type DeleteAccount,
  decide,
  decideArgs,
  deleteAccount,
  deleteItem,
  deleteItemArgs,
  monthLines,
  newHandId,
  type PlanLine,
  saveCategory,
  saveCategoryArgs,
  saveTag,
  saveTagArgs,
  setBill,
  setBillArgs,
  setPlan,
  setPlanArgs,
  setPreferences,
  setPreferencesArgs,
  updateAccount,
  updateAccountArgs,
  writtenGroup,
} from "@finances/core";
import type { BalanceAsk } from "../../../db/correction.ts";
import { fail, ok } from "../../contract.ts";
import {
  HOUSEHOLD_RULE,
  HOUSEHOLD_WIDE,
  limited,
  reachesOutside,
  staysInside,
  visibleFilters,
} from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { loadSnapshot } from "../read/load.ts";
import { accountsOf, nameTaken, reference, resolveMany, resolveOne } from "./refs.ts";

type Input<C> = C extends { plan(rows: never, input: infer I, now: string): unknown } ? I : never;

const created = <A extends { id?: string }>(args: A) => ({
  ...args,
  id: args.id ?? `manual:${crypto.randomUUID()}`,
  create: !args.id,
});

interface CopyReport {
  copied: string[];
  skipped: string[];
}

const withLastMonth = (
  lines: PlanLine[],
  budget: BudgetLine[],
  month: string,
  nameOf: (categoryId: string) => string,
) => {
  const planned = new Set([
    ...lines.map((l) => l.category),
    ...budget.filter((b) => b.month === month).map((b) => b.categoryId),
  ]);
  const last = monthLines(budget, addMonths(month, -1));
  const fresh = last.filter((b) => !planned.has(b.categoryId));
  const report: CopyReport = {
    copied: fresh.map((b) => nameOf(b.categoryId)),
    skipped: last.filter((b) => planned.has(b.categoryId)).map((b) => nameOf(b.categoryId)),
  };
  const copied = fresh.map((b) => ({ category: b.categoryId, planned_cents: b.plannedCents }));
  return { lines: [...lines, ...copied], report };
};

const copyNote = (report?: CopyReport) =>
  report
    ? `. Copied ${counted(report.copied.length, "line")} from last month${
        report.copied.length ? ` (${report.copied.join(", ")})` : ""
      }, skipped ${report.skipped.length} already planned${
        report.skipped.length ? ` (${report.skipped.join(", ")})` : ""
      }`
    : "";

type PlanArgs = Input<typeof setPlan>;
const copyReports = new WeakMap<PlanArgs, CopyReport>();

export const setPlanTool = commandTool<PlanArgs, PlanArgs>({
  name: "set_plan",
  title: "Set plan",
  description:
    "Sets a month's planned amounts by category, the savings target, sinking funds and categories left off the plan, or copies last month's plan. Settings alone need no month. Amounts are whole lines.",
  input: setPlanArgs,
  command: setPlan,
  async prepare(args, ctx) {
    if (args.month === undefined && (args.lines || args.copy_last_month))
      return refuse("invalid_input", "month is required with lines and copy_last_month");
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
    const nameOf = (id: string) => ref.categories.find((c) => c.id === id)?.name ?? id;
    const copied = copy ? withLastMonth(named, ref.budget, args.month as string, nameOf) : null;
    if (copied && !copied.report.copied.length && !copied.lines.length)
      return refuse(
        "invalid_input",
        copied.report.skipped.length
          ? `Nothing to copy: last month's lines are already planned in ${args.month}`
          : `Nothing to copy: no plan lines in ${addMonths(args.month as string, -1)}`,
      );
    const input: PlanArgs = {
      ...rest,
      ...(args.lines || copy ? { lines: copied?.lines ?? named } : {}),
      ...(args.off_category_ids ? { off_category_ids: off.value } : {}),
      ...(args.sinking_funds
        ? {
            sinking_funds: args.sinking_funds.map((f, i) => ({
              ...f,
              category: funds.value[i] as string,
            })),
          }
        : {}),
    };
    if (copied) copyReports.set(input, copied.report);
    return ok(input);
  },
  summary: ({ month }, rows, input) =>
    `Changed ${counted(rows, "plan row")}${month ? ` for ${month}` : ""}${copyNote(copyReports.get(input))}`,
});

type CategoryArgs = Pick<Input<typeof saveCategory>, "name" | "group"> & { id?: string };

export const saveCategoryTool = commandTool({
  name: "save_category",
  title: "Save category",
  description: "Creates, renames, regroups or disables a category.",
  input: saveCategoryArgs,
  command: saveCategory,
  async prepare(args: CategoryArgs, ctx) {
    const { categories } = await reference(ctx);
    const taken = nameTaken(categories, args.name, args.id);
    return taken
      ? refuse("invalid_input", `A category named ${taken.name} exists`)
      : ok(
          created({
            ...args,
            ...(args.group === undefined ? {} : { group: writtenGroup(args.group, categories) }),
          }),
        );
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

export const deleteAccountTool = commandTool<{ account: string }, DeleteAccount>({
  name: "delete_account",
  title: "Delete account",
  description:
    "Deletes an account made by hand that has no transactions and that no rule or bill names. Undo restores it.",
  input: { account: { kind: "ref", relation: "account" } },
  command: deleteAccount,
  async prepare(args, ctx) {
    const found = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!found.ok) return found;
    const id = found.value;
    const named = [
      ...(await ctx.ledger.rules()).flatMap((r) => r.criteria.accountIds ?? []),
      ...(await ctx.ledger.scheduleEntries()).map((e) => e.accountId),
    ];
    if (named.includes(id))
      return refuse("invalid_input", "A rule or a bill names this account: close it instead");
    const rows = await ctx.ledger.transactions({ accountIds: [id], limit: 1 });
    return ok({ id, empty: rows.length === 0 });
  },
  summary: () => "Deleted an account",
});

export const setBalanceTool = commandTool<{ account: string; balance_cents: number }, BalanceAsk>({
  name: "set_balance",
  title: "Set balance",
  description:
    "Sets what an account made by hand holds now. Writes a visible correction row, neither spending nor income. For credit and loan give the amount owed.",
  input: { account: { kind: "ref", relation: "account" }, balance_cents: { kind: "cents" } },
  command: correctBalance as unknown as Command<BalanceAsk>,
  async prepare(args, ctx) {
    const found = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!found.ok) return found;
    return ok({ account_id: found.value, balance_cents: args.balance_cents, today: ctx.today });
  },
  summary: () => "Set a balance",
});

export const createAccountTool = commandTool({
  name: "create_account",
  title: "Create account",
  description:
    "Creates an account kept by hand, such as cash. It counts in net worth from today; its balance is balance_cents plus its transactions. For credit and loan give the amount owed.",
  input: createAccountArgs,
  command: createAccount,
  async prepare(args: { name: string; type: string; balance_cents: number }, ctx) {
    if (limited(ctx)) return fail(HOUSEHOLD_WIDE);
    const taken = nameTaken(accountsOf(await reference(ctx)), args.name, undefined);
    return taken
      ? refuse("invalid_input", `An account named ${taken.name} exists`)
      : ok({ ...args, id: newHandId(Date.now(), crypto.randomUUID()), today: ctx.today });
  },
  summary: () => "Created an account",
});

export const updateAccountTool = commandTool({
  name: "update_account",
  title: "Update account",
  description:
    "Renames or hides an account. source manual: keep by statement after its feed ends. closed true, alone: close an unlisted one, or an imported one partly replaced.",
  input: updateAccountArgs,
  command: updateAccount,
  async prepare(
    args: {
      account: string;
      name?: string | null;
      hidden?: boolean;
      source?: "manual";
      closed?: boolean;
    },
    ctx,
  ) {
    const account = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!account.ok) return account;
    const feed = args.source ? { feed_ended: await ctx.ledger.feedEnded(account.value) } : {};
    const on = args.closed ? { on: ctx.today } : {};
    return ok({ ...args, ...feed, ...on, account: account.value });
  },
  async effects(input, ctx) {
    const { closed, account } = input as { closed?: boolean; account: string };
    if (!closed) return [];
    const { accounts = [] } = await reference(ctx);
    const closing = accounts.find((a) => a.id === account);
    if (closing?.source !== "monarch" && !closing?.openedOn) return [];
    const { now, after, difference } = closingWorth(accounts, account);
    return [`Net worth in cents now ${now}, after ${after}, difference ${difference}`];
  },
  summary: (args) => {
    if (args.closed) return "Closed an account";
    return args.source ? "Kept an account by statement" : "Updated an account";
  },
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
  description: "Keeps or dismisses a recurring charge (now decide_schedule_entry), or an insight.",
  input: decideArgs,
  command: decide,
  async prepare(args: Input<typeof decide>, ctx) {
    if (args.recurring) {
      const snapshot = await reference(ctx);
      const decided = await ctx.ledger.recurringDecisions();
      const entries = await ctx.ledger.scheduleEntries();
      const keys = [
        ...entries.filter((e) => e.accountId === null || ctx.allows(e.accountId)).map((e) => e.id),
        ...snapshot.recurring.map((r) => r.id),
        ...decided
          .map((d) => d.streamKey)
          .filter((key) => !limited(ctx) || ctx.allows(key.split("|")[1] ?? "")),
      ];
      const missing = unknownKey(keys, args.recurring.stream_key, "recurring charge");
      if (missing) return missing;
    }
    if (args.insight) {
      const keys = limited(ctx) ? [] : (await ctx.ledger.insights()).map((i) => i.key);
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

export const setBillTool = commandTool({
  name: "set_bill",
  title: "Set bill",
  description:
    "Now save_schedule_entry. Marks a charge's merchant as a bill (is_bill true, from transaction_id), or stops tracking one (is_bill false, from bill_id or transaction_id).",
  input: {
    ...setBillArgs,
    bill_id: {
      kind: "id",
      optional: true,
      description: "An entry_ids value from get_plan, or a get_recurring stream_key",
    },
  },
  command: setBill,
  async prepare(args: { transaction_id?: string; bill_id?: string; is_bill: boolean }, ctx) {
    if (!args.transaction_id && !args.bill_id)
      return refuse("invalid_input", "Give transaction_id or bill_id");
    const charge = args.transaction_id
      ? await ctx.ledger.transactionById(args.transaction_id)
      : null;
    if (args.transaction_id && !charge)
      return refuse("not_found", `No transaction with id ${args.transaction_id}`);
    if (charge && !ctx.allows(charge.accountId))
      return refuse(
        "account_not_allowed",
        "The charge is in an account this connection cannot change",
      );
    const snapshot = await loadSnapshot(ctx);
    const entries = billMarks(
      snapshot.schedule ?? [],
      { ...(charge ? { charge } : {}), ...(args.bill_id ? { billId: args.bill_id } : {}) },
      args.is_bill,
    );
    return entries.length > 0
      ? ok({ ...args, entries })
      : refuse("not_found", "No bill or recurring charge matches", {
          fix: "Use a charge in an expense category, a bill_id from get_plan or a stream_key from get_recurring",
        });
  },
  summary: (args) => (args.is_bill ? "Marked a bill" : "Stopped tracking a bill"),
});

export const deleteItemTool = commandTool({
  name: "delete_item",
  title: "Delete item",
  description: "Deletes a rule, tag or saved filter. Undo restores it.",
  input: deleteItemArgs,
  command: deleteItem,
  async prepare(args: Input<typeof deleteItem>, ctx) {
    if (args.kind === "rule") {
      const rule = (await ctx.ledger.rules()).find((r) => r.id === args.id);
      return staysInside(ctx, rule?.criteria.accountIds) ? ok(args) : fail(HOUSEHOLD_RULE);
    }
    if (args.kind === "saved_filter") {
      const filters = await ctx.ledger.savedFilters();
      if (!visibleFilters(ctx, filters).some((f) => f.id === args.id))
        return refuse("not_found", "saved filter not found");
      const filter = filters.find((f) => f.id === args.id);
      const reaches = [
        ...(filter?.query.accountIds ?? []),
        ...(filter?.query.exceptAccountIds ?? []),
      ];
      return reachesOutside(ctx, reaches) ? fail(HOUSEHOLD_RULE) : ok(args);
    }
    if (limited(ctx)) return fail(HOUSEHOLD_WIDE);
    const tagged = await ctx.ledger.transactions({ tagIds: [args.id], limit: 10_000 });
    return ok({ ...args, tagged: tagged.map((t) => t.id) });
  },
  summary: ({ kind }) => `Deleted a ${kind.replace("_", " ")}`,
});

export const setPreferencesTool = commandTool({
  name: "set_preferences",
  title: "Set preferences",
  description:
    "Changes display and planning preferences. get_reference lists them with allowed values.",
  input: setPreferencesArgs,
  command: setPreferences,
  prepare: async (args: Input<typeof setPreferences>) =>
    Object.keys(args.values ?? {}).length
      ? ok(args)
      : refuse("invalid_input", "values must set at least one preference"),
  summary: (_, rows) => `Changed ${counted(rows, "preference")}`,
});
