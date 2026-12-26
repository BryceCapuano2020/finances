import type { ChangeRow } from "@finances/core";
import { defineWriteTool, ok } from "../../contract.ts";
import { refuse } from "../../plan/command-tool.ts";
import { counted, countRecords } from "../../rows.ts";
import { reference, resolveOne } from "./refs.ts";

interface Merge {
  from: string;
  into: string;
}

const MOVED_LIMIT = 10_000;

export const mergeCategoriesTool = defineWriteTool<Merge, Merge>({
  name: "merge_categories",
  title: "Merge categories",
  description:
    "Moves every transaction, plan line, rule, saved filter and schedule entry from one category into another of the same kind, then removes the first. One row per category and transaction. Undo restores both.",
  input: {
    from: { kind: "text", maxLength: 200, description: "Category id or name to remove" },
    into: { kind: "text", maxLength: 200, description: "Category id or name to keep" },
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  limits: "counted",
  async plan(args, ctx) {
    if (ctx.connection.accountIds !== "all")
      return refuse(
        "account_not_allowed",
        "Merging recategorizes transactions in every account, so it needs a connection with all accounts",
      );
    const { categories, budget, rules } = await reference(ctx);
    const from = resolveOne(categories, args.from, "category");
    const into = resolveOne(categories, args.into, "category");
    if (!from.ok) return from;
    if (!into.ok) return into;
    if (from.value === into.value)
      return refuse("invalid_input", "A category cannot merge into itself");
    const [source, target] = [from.value, into.value].map((id) =>
      categories.find((c) => c.id === id),
    );
    if (source?.kind !== target?.kind)
      return refuse("invalid_input", "Categories must be the same kind to merge");
    const moved = await ctx.ledger.transactions({ categoryIds: [from.value], limit: MOVED_LIMIT });
    const split = (await ctx.ledger.splitTransactionsIn(from.value)).filter((t) =>
      ctx.allows(t.accountId),
    );
    const filters = (await ctx.ledger.savedFilters()).filter((f) =>
      [...(f.query.categoryIds ?? []), ...(f.query.exceptCategoryIds ?? [])].includes(from.value),
    );
    const scheduled = (await ctx.ledger.scheduleEntries()).filter(
      (e) => e.categoryId === from.value,
    );
    const move = (
      entity: ChangeRow["entity"],
      entityId: string,
      field: string,
      label: string,
    ): ChangeRow => ({ entity, entityId, field, before: from.value, after: into.value, label });
    const rows: ChangeRow[] = [
      {
        entity: "category",
        entityId: from.value,
        field: "merged_into",
        before: null,
        after: into.value,
        label: source?.name ?? from.value,
      },
      ...moved.map((t) => ({
        entity: "transaction" as const,
        entityId: t.id,
        field: "category_id",
        before: from.value,
        after: into.value,
        label: t.merchant,
      })),
    ];
    rows.push(
      ...split.map((t) => move("transaction", t.id, "split_category_id", t.merchant)),
      ...budget
        .filter((b) => b.categoryId === from.value)
        .map((b) =>
          move(
            "budget_line",
            `${b.month}|${b.categoryId}`,
            "category_id",
            source?.name ?? from.value,
          ),
        ),
      ...rules.flatMap((r) => [
        ...(r.actions.setCategoryId === from.value
          ? [move("rule", r.id, "set_category_id", r.id)]
          : []),
        ...(r.actions.paybackCategoryId === from.value
          ? [move("rule", r.id, "payback_category_id", r.id)]
          : []),
      ]),
      ...filters.map((f) => move("setting", `saved_filter:${f.id}`, "category_ids", f.name)),
      ...scheduled.map((e) => move("setting", `schedule:${e.id}`, "category_id", e.name)),
    );
    return ok({
      ops: { from: from.value, into: into.value },
      preview: rows,
      rows: countRecords(rows),
      summary: `Merged ${source?.name} into ${target?.name}, moving ${counted(moved.length, "transaction")}`,
    });
  },
  async apply({ from, into }, ctx) {
    const { outcome, changeId } = await ctx.ledger.mergeCategoryLogged(from, into);
    return outcome === "merged"
      ? ok({ changeId })
      : refuse("stale", "The categories changed while merging. Preview again");
  },
});
