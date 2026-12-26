import { type Named, refFix, resolveRef, type Snapshot } from "@finances/core";
import { fail, type Outcome, ok, type ToolContext } from "../../contract.ts";
import { refuse } from "../../plan/command-tool.ts";

export type Reference = Pick<
  Snapshot,
  "accounts" | "categories" | "tags" | "rules" | "budget" | "recurring"
>;

export const reference = (ctx: ToolContext): Promise<Reference> =>
  ctx.ledger.snapshot(ctx.today, ctx.today);

export const filedUnder = (categories: Named[]): Named[] =>
  categories.some((c) => c.name === "Uncategorized")
    ? categories
    : [...categories, { id: "", name: "Uncategorized" }];

export const accountsOf = (ref: Reference): Named[] =>
  ref.accounts.map((a) => ({ id: a.id, name: a.userName ?? a.name }));

export const resolveMany = (items: Named[], refs: string[], what: string): Outcome<string[]> => {
  const ids: string[] = [];
  for (const ref of refs) {
    const found = resolveRef(ref, items);
    if (!found.ok)
      return found.code === "not_found"
        ? refuse("not_found", `No ${what} named ${ref}`, {
            closest: found.closest,
            fix: refFix(what, "not_found"),
          })
        : fail({
            code: "ambiguous_name",
            message: `More than one ${what} matches ${ref}`,
            fix: refFix(what, "ambiguous_name"),
            closest: found.closest,
            candidates: found.candidates,
          });
    ids.push(found.id);
  }
  return ok(ids);
};

export const resolveOne = (items: Named[], ref: string, what: string): Outcome<string> => {
  const found = resolveMany(items, [ref], what);
  return found.ok ? ok(found.value[0] as string) : fail(found.error);
};

const plainName = (name: string) => name.trim().toLowerCase();

export const nameTaken = (items: Named[], name: string | undefined, id: string | undefined) =>
  name === undefined
    ? undefined
    : items.find((i) => i.id !== id && plainName(i.name) === plainName(name));
