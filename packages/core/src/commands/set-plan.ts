import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, type Op, refused } from "./types.ts";

export interface PlanLine {
  category: string;
  planned_cents: number | null;
}

interface SinkingFundArg {
  category: string;
  target_cents: number;
  due_date: string;
}

export interface PlanEdit {
  month?: string;
  lines?: PlanLine[];
  savings_target_cents?: number;
  sinking_funds?: SinkingFundArg[];
  off_category_ids?: string[];
  copy_last_month?: boolean;
}

const line: Args = {
  category: { kind: "ref", relation: "category" },
  planned_cents: { kind: "cents", min: 0, nullable: true },
};

const fund: Args = {
  category: { kind: "ref", relation: "category" },
  target_cents: { kind: "cents", min: 0 },
  due_date: { kind: "date" },
};

export const setPlanArgs: Args = {
  month: { kind: "month", optional: true },
  lines: { kind: "list", of: { kind: "object", fields: line }, maxItems: 200, optional: true },
  savings_target_cents: { kind: "cents", min: 0, optional: true },
  sinking_funds: {
    kind: "list",
    of: { kind: "object", fields: fund },
    maxItems: 50,
    optional: true,
  },
  off_category_ids: {
    kind: "list",
    of: { kind: "ref", relation: "category" },
    maxItems: 200,
    optional: true,
    description: "Categories left out of the plan. Replaces the list",
  },
  copy_last_month: { kind: "boolean", optional: true },
};

const touchesSettings = (input: PlanEdit) =>
  input.savings_target_cents !== undefined ||
  input.sinking_funds !== undefined ||
  input.off_category_ids !== undefined;

const settingsOp = (current: ChangeRecord | null, input: PlanEdit): Op => ({
  kind: "upsert",
  table: "budget_settings",
  key: { id: 1 },
  values: {
    savings_target_cents: input.savings_target_cents ?? current?.savings_target_cents ?? 0,
    capped_category_ids_json: current?.capped_category_ids_json ?? "[]",
    off_category_ids_json: input.off_category_ids
      ? JSON.stringify(input.off_category_ids)
      : (current?.off_category_ids_json ?? "[]"),
    sinking_funds_json: input.sinking_funds
      ? JSON.stringify(
          input.sinking_funds.map((f) => ({
            categoryId: f.category,
            targetCents: f.target_cents,
            dueDate: f.due_date,
          })),
        )
      : (current?.sinking_funds_json ?? "[]"),
    buffer_target_cents: current?.buffer_target_cents ?? null,
  },
});

export const setPlan: Command<PlanEdit> = {
  name: "set_plan",
  object: "budget",
  destructive: false,
  parse: (raw) => validateArgs<PlanEdit>(setPlanArgs, raw),

  reads: (input) => [
    ...(input.lines ?? []).flatMap((l) => [
      { table: "budget_lines", key: { month: input.month ?? "", category_id: l.category } },
      { table: "categories", key: { id: l.category } },
    ]),
    ...(input.sinking_funds ?? []).map((f) => ({ table: "categories", key: { id: f.category } })),
    ...(input.off_category_ids ?? []).map((id) => ({ table: "categories", key: { id } })),
    { table: "budget_settings", key: { id: 1 } },
  ],

  plan(rows, input) {
    const lines = input.lines ?? [];
    if (input.month === undefined && (input.lines || input.copy_last_month))
      return refused("invalid_input", "month is required with lines and copy_last_month");
    if (!lines.length && !touchesSettings(input))
      return refused(
        "invalid_input",
        "give lines, savings_target_cents, sinking_funds or off_category_ids",
      );
    const fundCount = input.sinking_funds?.length ?? 0;
    const funds = rows.slice(lines.length * 2, lines.length * 2 + fundCount);
    const off = rows.slice(lines.length * 2 + fundCount, -1);
    const missing = [
      ...lines.filter((_, i) => !rows[i * 2 + 1]).map((l) => l.category),
      ...(input.sinking_funds ?? []).filter((_, i) => !funds[i]).map((f) => f.category),
      ...(input.off_category_ids ?? []).filter((_, i) => !off[i]),
    ];
    if (missing.length) return refused("not_found", "category not found", { categories: missing });
    const lineOps = lines.flatMap((l, i): Op[] => {
      const key = { month: input.month as string, category_id: l.category };
      const current = rows[i * 2];
      if (l.planned_cents === null)
        return current ? [{ kind: "delete", table: "budget_lines", key }] : [];
      const values = {
        planned_cents: l.planned_cents,
        rollover_cents: current?.rollover_cents ?? 0,
        source: null,
      };
      return [{ kind: "upsert", table: "budget_lines", key, values }];
    });
    const settings = touchesSettings(input) ? [settingsOp(rows.at(-1) ?? null, input)] : [];
    return { ok: true, plan: { ops: [...lineOps, ...settings] } };
  },
};
