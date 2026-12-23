import {
  camelKeys,
  type DecideSchedule,
  type DeleteSchedule,
  decideScheduleArgs,
  decideScheduleEntry,
  deleteScheduleArgs,
  deleteScheduleEntry,
  type IsoMonth,
  MAX_SCHEDULE_ITEMS,
  monthOf,
  type SaveSchedule,
  saveScheduleEntry,
  scheduleInputArgs,
  snakeKeys,
} from "@finances/core";
import { planMoves } from "../../../db/plan-moves.ts";
import { type Outcome, ok, type ToolContext } from "../../contract.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, type Reference, reference, resolveOne } from "./refs.ts";
import { newScheduleIds } from "./schedule-ids.ts";

const snakeName = (name: string) => Object.keys(snakeKeys({ [name]: 0 }))[0] as string;

const snakeFields = <V>(fields: Record<string, V>) =>
  Object.fromEntries(Object.entries(fields).map(([name, arg]) => [snakeName(name), arg]));

const list = <F>(fields: F) =>
  ({
    kind: "list",
    of: { kind: "object", fields },
    maxItems: MAX_SCHEDULE_ITEMS,
  }) as const;

const EXAMPLE = {
  entries: [
    {
      kind: "bill",
      name: "City Power",
      amount_cents: -9_000,
      cadence: { every: "month", interval: 1, day: 5 },
      anchor: "2030-01-05",
    },
  ],
};

const openTo = (ctx: ToolContext) => (e: { accountId: string | null }) =>
  e.accountId === null || ctx.allows(e.accountId);

/**
 * The stored list, refused when a named entry is out of reach. This comes before the command
 * checks anything, so its messages say nothing about a hidden entry.
 */
const reachable = async (ctx: ToolContext, ids: (string | undefined)[]) => {
  const stored = await ctx.ledger.scheduleEntries();
  const hidden = stored.some((e) => ids.includes(e.id) && !openTo(ctx)(e));
  return hidden
    ? refuse("account_not_allowed", "this connection cannot change that account")
    : ok(stored);
};

interface Item {
  id?: string;
  category_id?: string | null;
  account_id?: string | null;
}

/** A name or an id. Names are only looked up among the accounts this connection may use. */
const named = (item: Item, ref: Reference, ctx: ToolContext): Outcome<Item> => {
  const resolved = { ...item };
  const { account_id: account, category_id: category } = item;
  if (account && !ref.accounts.some((a) => a.id === account)) {
    const open = accountsOf(ref).filter((a) => ctx.allows(a.id));
    const found = resolveOne(open, account, "account");
    if (!found.ok) return found;
    resolved.account_id = found.value;
  }
  if (category) {
    const found = resolveOne(ref.categories, category, "category");
    if (!found.ok) return found;
    resolved.category_id = found.value;
  }
  return ok(resolved);
};

export const saveScheduleEntryTool = commandTool<
  { entries: Item[]; plan_month?: IsoMonth },
  SaveSchedule
>({
  name: "save_schedule_entry",
  title: "Save schedule entries",
  description:
    "Adds or edits entries. Give id to edit. A new one needs kind, name, amount_cents, cadence, anchor. amount_cents: paychecks positive, else negative. payees replaces the list, add_payees adds. For an offered amount set amount_from to since. Saves as confirmed.",
  input: {
    entries: list({
      id: { kind: "id", optional: true },
      add_payees: scheduleInputArgs.payees,
      ...snakeFields(scheduleInputArgs),
    }),
    plan_month: {
      kind: "month",
      optional: true,
      description: "Month whose plan follows a new amount. Default now",
    },
  },
  example: EXAMPLE,
  command: saveScheduleEntry,
  async prepare({ entries, plan_month: month }, ctx) {
    const stored = await reachable(
      ctx,
      entries.map((e) => e.id),
    );
    if (!stored.ok) return stored;
    const ref = await reference(ctx);
    const resolved: Item[] = [];
    for (const item of entries) {
      const found = named(item, ref, ctx);
      if (!found.ok) return found;
      resolved.push(found.value);
    }
    const fresh = await newScheduleIds(
      resolved.filter((e) => !e.id) as Record<string, unknown>[],
      ctx.connection.id,
      (ids) => ctx.ledger.takenScheduleIds(ids),
    );
    const items = resolved.map(({ id, ...fields }) => ({
      ...camelKeys(fields),
      id: id ?? (fresh.shift() as string),
      create: !id,
    })) as SaveSchedule["entries"];
    // A suggestion in a hidden account stays; the next sync drops it if the new entry covers it.
    const suggestionIds = stored.value
      .filter((e) => e.state === "suggested" && openTo(ctx)(e))
      .map((e) => e.id);
    const amounts = items.flatMap(({ create, id, amountCents }) =>
      create || amountCents === undefined ? [] : [{ id: id as string, amountCents }],
    );
    const lines = await planMoves(ctx.ledger, amounts, month ?? monthOf(ctx.today), ctx.today);
    return ok({ entries: items, suggestionIds, lines, today: ctx.today });
  },
  summary: ({ entries }) => `Saved ${counted(entries.length, "schedule item")}`,
});

export const decideScheduleEntryTool = commandTool<
  { decisions: Record<string, unknown>[] },
  DecideSchedule
>({
  name: "decide_schedule_entry",
  title: "Decide schedule entries",
  description:
    "Confirms, dismisses or ends schedule entries. Confirm clears an end date. dismiss-edit turns down an edit get_schedule offered and changes nothing else.",
  input: { decisions: list(snakeFields(decideScheduleArgs)) },
  command: decideScheduleEntry,
  async prepare({ decisions }, ctx) {
    const found = await reachable(
      ctx,
      decisions.map((d) => d.id as string),
    );
    if (!found.ok) return found;
    return ok({
      decisions: decisions.map((d) => camelKeys(d)) as unknown as DecideSchedule["decisions"],
      today: ctx.today,
    });
  },
  summary: ({ decisions }) => `Decided ${counted(decisions.length, "schedule item")}`,
});

export const deleteScheduleEntryTool = commandTool<DeleteSchedule, DeleteSchedule>({
  name: "delete_schedule_entry",
  title: "Delete schedule entries",
  description:
    "Deletes bills, paychecks or subscriptions. Undo restores them. Dismiss instead to stop sync suggesting one again.",
  input: deleteScheduleArgs,
  command: deleteScheduleEntry,
  async prepare(args, ctx) {
    const found = await reachable(ctx, args.ids);
    return found.ok ? ok(args) : found;
  },
  summary: ({ ids }) => `Deleted ${counted(ids.length, "schedule item")}`,
});
