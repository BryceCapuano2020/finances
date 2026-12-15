import type { ChangeRecord } from "../changes/types.ts";
import { type Args, argOf, validateArgs } from "../objects/args.ts";
import { categoryObject } from "../objects/category.ts";
import { goalObject } from "../objects/goal.ts";
import { keepByStatement } from "./keep-by-statement.ts";
import { type Command, type Planned, refused } from "./types.ts";

export type Created = { id: string; create: boolean };

export const created: Args = { id: { kind: "id" }, create: { kind: "boolean" } };
export const optionalId: Args = { id: { kind: "id", optional: true } };

export const upsert = (table: string, id: string, values: ChangeRecord): Planned => ({
  ok: true,
  plan: { ops: [{ kind: "upsert", table, key: { id }, values }] },
});

export const existence = (current: ChangeRecord | null, input: Created, what: string) => {
  if (input.create && current) return refused("invalid_input", `a ${what} with that id exists`);
  if (!input.create && !current) return refused("not_found", `${what} not found`);
  return null;
};

const defined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));

export interface CategorySave extends Created {
  name?: string;
  group?: string;
  kind?: "income" | "expense" | "transfer";
  variability?: "fixed" | "flexible" | "non_monthly" | null;
  rollover?: boolean;
  emoji?: string;
  disabled?: boolean;
}

const categoryArgs: Args = {
  name: argOf(categoryObject.properties.name, { optional: true }),
  group: argOf(categoryObject.properties.group, { optional: true }),
  kind: argOf(categoryObject.properties.kind, { optional: true }),
  variability: argOf(categoryObject.properties.variability, { optional: true }),
  rollover: argOf(categoryObject.properties.rollover, { optional: true }),
  emoji: argOf(categoryObject.properties.emoji, { optional: true }),
  disabled: argOf(categoryObject.properties.disabled, { optional: true }),
};

export const saveCategoryArgs: Args = { ...optionalId, ...categoryArgs };

export const saveCategory: Command<CategorySave> = {
  name: "save_category",
  object: "category",
  destructive: false,
  parse: (raw) => validateArgs<CategorySave>({ ...created, ...categoryArgs }, raw),
  reads: ({ id }) => [{ table: "categories", key: { id } }],
  plan([current = null], input) {
    const refusal = existence(current, input, "category");
    if (refusal) return refusal;
    if (!current && !input.name) return refused("invalid_input", "name is required");
    const kind = input.kind ?? current?.kind ?? "expense";
    return upsert("categories", input.id, {
      name: input.name ?? current?.name ?? "",
      grp: input.group ?? current?.grp ?? "Other",
      kind,
      variability:
        input.variability === undefined ? (current?.variability ?? null) : input.variability,
      rollover: input.rollover === undefined ? (current?.rollover ?? 0) : Number(input.rollover),
      emoji: input.emoji ?? current?.emoji ?? "",
      disabled: input.disabled === undefined ? (current?.disabled ?? 0) : Number(input.disabled),
      kind_from_user: current && (current.kind_from_user === 1 || kind !== current.kind) ? 1 : 0,
    });
  },
};

export interface TagSave extends Created {
  name: string;
}

export const saveTagArgs: Args = { ...optionalId, name: { kind: "text", maxLength: 100 } };

export const saveTag: Command<TagSave> = {
  name: "save_tag",
  object: "tag",
  destructive: false,
  parse: (raw) =>
    validateArgs<TagSave>({ ...created, name: { kind: "text", maxLength: 100 } }, raw),
  reads: ({ id, name }) => [
    { table: "tags", key: { id } },
    { table: "tags", key: { name } },
  ],
  plan([current = null, named = null], input) {
    const refusal = existence(current, input, "tag");
    if (refusal) return refusal;
    if (!input.name.trim()) return refused("invalid_input", "name is required");
    if (named && named.id !== input.id)
      return refused("invalid_input", `a tag named ${input.name} exists`);
    return upsert("tags", input.id, { name: input.name.trim() });
  },
};

export interface GoalSave extends Created {
  name?: string;
  target_cents?: number;
  current_cents?: number;
  target_month?: string | null;
  monthly_planned_cents?: number;
  account_ids?: string[];
}

const goalArgs: Args = {
  name: argOf(goalObject.properties.name, { optional: true }),
  target_cents: argOf(goalObject.properties.targetCents, { optional: true }),
  current_cents: argOf(goalObject.properties.currentCents, { optional: true }),
  target_month: argOf(goalObject.properties.targetMonth, { optional: true }),
  monthly_planned_cents: argOf(goalObject.properties.monthlyPlannedCents, { optional: true }),
  account_ids: argOf(goalObject.properties.accountIds, { optional: true }),
};

export const saveGoalArgs: Args = { ...optionalId, ...goalArgs };

export const saveGoal: Command<GoalSave> = {
  name: "save_goal",
  object: "goal",
  destructive: false,
  parse: (raw) => validateArgs<GoalSave>({ ...created, ...goalArgs }, raw),
  reads: ({ id }) => [{ table: "goals", key: { id } }],
  accounts: ([current = null], input) =>
    input.account_ids ?? (current ? JSON.parse(String(current.account_ids_json)) : []),
  plan([current = null], input) {
    const refusal = existence(current, input, "goal");
    if (refusal) return refusal;
    if (!current && (!input.name || input.target_cents === undefined))
      return refused("invalid_input", "name and target_cents are required");
    const set = defined({
      name: input.name,
      target_cents: input.target_cents,
      current_cents: input.current_cents,
      monthly_planned_cents: input.monthly_planned_cents,
      account_ids_json: input.account_ids && JSON.stringify(input.account_ids),
      target_month: input.target_month === undefined ? undefined : (input.target_month ?? ""),
    });
    return upsert("goals", input.id, {
      source: current?.source ?? "manual",
      name: "",
      target_cents: 0,
      current_cents: 0,
      monthly_planned_cents: 0,
      account_ids_json: "[]",
      target_month: "",
      ...current,
      ...set,
    });
  },
};

export interface AccountEdit {
  account: string;
  name?: string | null;
  hidden?: boolean;
  source?: "manual";
  feed_ended?: boolean;
}

export const updateAccountArgs: Args = {
  account: { kind: "ref", relation: "account" },
  name: { kind: "text", maxLength: 100, nullable: true, optional: true },
  hidden: { kind: "boolean", optional: true },
  source: { kind: "enum", values: ["manual"], optional: true },
};

export const updateAccount: Command<AccountEdit> = {
  name: "update_account",
  object: "account",
  destructive: false,
  parse: (raw) =>
    validateArgs<AccountEdit>(
      { ...updateAccountArgs, feed_ended: { kind: "boolean", optional: true } },
      raw,
    ),
  reads: ({ account }) => [{ table: "accounts", key: { id: account } }],
  accounts: (_, { account }) => [account],
  plan([current = null], { account, name, hidden, source, feed_ended }) {
    if (!current) return refused("not_found", "account not found");
    if (name === undefined && hidden === undefined && source === undefined)
      return refused("invalid_input", "give name, hidden or source");
    const kept = source
      ? keepByStatement.plan([current], { account, feed_ended: feed_ended ?? false }, "")
      : null;
    if (kept && !kept.ok) return kept;
    const values = defined({
      user_name: name === undefined ? undefined : name?.trim() || null,
      hidden: hidden === undefined ? undefined : Number(hidden),
      source: kept?.plan.ops.length ? "manual" : undefined,
    });
    if (!Object.keys(values).length) return { ok: true, plan: { ops: [] } };
    return {
      ok: true,
      plan: { ops: [{ kind: "update", table: "accounts", key: { id: account }, values }] },
    };
  },
};
