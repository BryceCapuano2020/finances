import {
  type Args,
  type Command,
  type CommandError,
  type JsonValue,
  validateArgs,
} from "@finances/core";
import type { Grant } from "../../db/write/run.ts";
import {
  defineWriteTool,
  fail,
  type Outcome,
  ok,
  type ToolContext,
  type ToolError,
  type WriteToolDef,
} from "../contract.ts";

type Expected = Record<string, Record<string, JsonValue>>;

const FIXES: Record<CommandError["code"], string> = {
  not_found: "Check the id or name with get_reference or search_transactions",
  invalid_input: "Fix the arguments named in the message and retry",
  insufficient_scope: "Reconnect and grant ledger:write",
  amount_mismatch: "Pair rows with the same amount. find_duplicates lists them",
  account_not_allowed: "Pick rows in accounts this connection may change",
  too_many_rows: "Split the change into calls of at most 500 rows",
  stale: "Run the call again with dry_run: true and use the new before values",
  import_has_feed: "Import statements only into manual or Monarch-imported accounts",
  import_unbalanced: "Check the rows against the statement, using difference_cents and hints",
  already_undone: "Nothing to do. list_changes shows the undo",
  linked_row: "Pass unlink: true to drop the payback or transfer links, or leave those rows out",
  sync_not_undoable: "Bank sync changes come back on the next sync. Edit the rows instead",
};

const RELINK_FIX = "Pass replace: true to move the payback from existing_charge_id to this charge";

const SPLIT_FIX =
  "Give every line a nonzero amount with the row's sign, adding up to the amount. difference_cents is how far off they are";

const fixFor = ({ code, details }: CommandError) => {
  if (details && "existing_charge_id" in details) return RELINK_FIX;
  return code === "amount_mismatch" && details && "difference_cents" in details
    ? SPLIT_FIX
    : FIXES[code];
};

const toolError = ({ code, message, details }: CommandError): ToolError => ({
  code,
  message,
  fix: fixFor({ code, message, ...(details ? { details } : {}) }),
  ...(details && code !== "account_not_allowed" ? { details } : {}),
});

export const refuse = (
  code: CommandError["code"],
  message: string,
  extra: Partial<ToolError> = {},
): Outcome<never> => fail({ ...toolError({ code, message }), ...extra });

const grantOf = (ctx: ToolContext): Grant => ({
  scopes: ctx.connection.scopes,
  accountIds: ctx.connection.accountIds,
});

interface CommandToolSpec<A, Input> {
  name: string;
  title: string;
  description: string;
  input: Args;
  example?: Record<string, unknown>;
  normalize?(args: Record<string, unknown>): Record<string, unknown>;
  removed?(args: Record<string, unknown>): string | null;
  command: Command<Input>;
  prepare(args: A, ctx: ToolContext): Promise<Outcome<Input>>;
  summary(args: A, rows: number, input: Input): string;
  limits?: "counted" | "exempt";
  previewRequired?: boolean;
  rows?(input: Input, changed: number): number;
  reportLimit?: number;
  effects?(input: Input, ctx: ToolContext): Promise<JsonValue[]>;
  chunks?(input: Input): Input[];
}

interface Call<Input> {
  input: Input;
  expected?: Expected;
}

const EXPECTED_ARG = {
  kind: "any",
  optional: true,
  description: "{ entity_id: { field: before } } from a dry run",
} as const;

export const commandTool = <A, Input>(
  spec: CommandToolSpec<A, Input>,
): WriteToolDef<unknown, unknown> => {
  const run = (call: Call<Input>, ctx: ToolContext, dryRun: boolean) =>
    ctx.ledger.run(spec.command, call.input, {
      dryRun,
      grant: grantOf(ctx),
      ...(call.expected ? { expected: call.expected } : {}),
    });
  const input: Args = { ...spec.input, expected: EXPECTED_ARG };
  return defineWriteTool<unknown, Call<Input>>({
    name: spec.name,
    title: spec.title,
    description: spec.description,
    input,
    ...(spec.example ? { example: spec.example } : {}),
    ...(spec.normalize ? { normalize: spec.normalize } : {}),
    ...(spec.removed ? { removed: spec.removed } : {}),
    annotations: {
      readOnlyHint: false,
      destructiveHint: spec.command.destructive,
      idempotentHint: false,
      openWorldHint: false,
    },
    limits: spec.limits ?? "counted",
    ...(spec.previewRequired ? { previewRequired: true } : {}),
    async plan(raw, ctx, dryRun) {
      if (!ctx.connection.scopes.includes("ledger:write"))
        return refuse("insufficient_scope", `${spec.name} needs the ledger:write scope`);
      const parsed = validateArgs<A & { expected?: Expected }>(input, raw);
      if (!parsed.ok)
        return refuse("invalid_input", parsed.error, spec.example ? { example: spec.example } : {});
      const { expected, ...args } = parsed.value;
      const prepared = await spec.prepare(args as A, ctx);
      if (!prepared.ok) return prepared;
      const call = { input: prepared.value, ...(expected ? { expected } : {}) };
      const outcome = await run(call, ctx, true);
      if (!outcome.ok) return fail(toolError(outcome));
      const { preview, count, report } = outcome.plan;
      const lines = [
        ...(report?.slice(0, spec.reportLimit ?? report.length) ?? []),
        ...((dryRun && (await spec.effects?.(prepared.value, ctx))) || []),
      ];
      return ok({
        ops: call,
        preview,
        ...(report || lines.length ? { report: lines } : {}),
        rows: spec.rows ? spec.rows(prepared.value, count) : count,
        summary: spec.summary(args as A, count, prepared.value),
      });
    },
    async apply(call, ctx) {
      let changeId: string | null = null;
      for (const input of spec.chunks ? spec.chunks(call.input) : [call.input]) {
        const outcome = await run({ ...call, input }, ctx, false);
        if (!outcome.ok) return fail(toolError(outcome));
        changeId ??= outcome.plan.changeId;
      }
      return ok({ changeId });
    },
  }) as WriteToolDef<unknown, unknown>;
};
