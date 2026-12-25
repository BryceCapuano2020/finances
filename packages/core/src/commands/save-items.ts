import type { ChangeRecord } from "../changes/types.ts";
import type { Variability } from "../domain.ts";
import { type Args, argOf, validateArgs } from "../objects/args.ts";
import { categoryObject, fitCategory } from "../objects/category.ts";
import { normalizeTagName, tagNameProblem } from "../objects/tag.ts";
import { closeAccount } from "./close-account.ts";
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

interface CategorySave extends Created {
  name?: string;
  group?: string;
  kind?: "income" | "expense" | "transfer";
  variability?: Variability | null;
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
    const kind = (input.kind ?? current?.kind ?? "expense") as string;
    const variability = (
      input.variability === undefined ? (current?.variability ?? null) : input.variability
    ) as Variability | null;
    const fitted = fitCategory({
      kind,
      variability,
      rollover: input.rollover ?? current?.rollover === 1,
    });
    const asGiven = kind === "expense" && (input.variability === null || current?.kind === kind);
    return upsert("categories", input.id, {
      name: input.name?.trim() ?? current?.name ?? "",
      grp: input.group ?? current?.grp ?? "Other",
      kind,
      variability: asGiven ? variability : fitted.variability,
      rollover: Number(fitted.rollover),
      emoji: input.emoji ?? current?.emoji ?? "",
      disabled: input.disabled === undefined ? (current?.disabled ?? 0) : Number(input.disabled),
      kind_from_user: current && (current.kind_from_user === 1 || kind !== current.kind) ? 1 : 0,
    });
  },
};

interface TagSave extends Created {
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
    { table: "tags", key: { name: normalizeTagName(name) } },
  ],
  plan([current = null, named = null], input) {
    const refusal = existence(current, input, "tag");
    if (refusal) return refusal;
    const name = normalizeTagName(input.name);
    if (!name) return refused("invalid_input", "name is required");
    const problem = tagNameProblem(name);
    if (problem) return refused("invalid_input", problem);
    if (named && named.id !== input.id)
      return refused("invalid_input", `a tag named ${name} exists`);
    return upsert("tags", input.id, { name });
  },
};

export interface AccountEdit {
  account: string;
  name?: string | null;
  hidden?: boolean;
  source?: "manual";
  closed?: boolean;
  feed_ended?: boolean;
  on?: string;
}

export const updateAccountArgs: Args = {
  account: { kind: "ref", relation: "account" },
  name: { kind: "text", maxLength: 100, nullable: true, optional: true },
  hidden: { kind: "boolean", optional: true },
  source: { kind: "enum", values: ["manual"], optional: true },
  closed: { kind: "boolean", optional: true },
};

const filledIn: Args = {
  feed_ended: { kind: "boolean", optional: true },
  on: { kind: "date", optional: true },
};

export const updateAccount: Command<AccountEdit> = {
  name: "update_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<AccountEdit>({ ...updateAccountArgs, ...filledIn }, raw),
  reads: ({ account }) => closeAccount.reads({ account, on: "" }),
  accounts: (_, { account }) => [account],
  plan(
    [current = null, part = null],
    { account, name, hidden, source, closed, feed_ended, on = "" },
  ) {
    if (!current) return refused("not_found", "account not found");
    const edits = [name, hidden, source].filter((v) => v !== undefined).length;
    if (closed !== undefined) {
      if (!closed || edits) return refused("invalid_input", "give closed true on its own");
      return closeAccount.plan([current, part], { account, on }, "");
    }
    if (!edits) return refused("invalid_input", "give name, hidden, source or closed");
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
