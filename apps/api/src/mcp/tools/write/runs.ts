import { defineWriteTool, fail, ok } from "../../contract.ts";

interface RunInput {
  run_id: string;
  name: string;
}

const MAX_NAME = 60;

const conflict = (message: string) => fail({ code: "conflict", message, fix: "Use a new run_id" });

export const startRunTool = defineWriteTool<RunInput, RunInput>({
  name: "start_run",
  title: "Start a run",
  description:
    "Opens a named run. You pick the run_id, 1 to 100 letters, digits, . : - _, like close-the-month-2030-12-02. Pass it on each write of the job. undo_change with its session_id reverts it all. Safe to repeat.",
  input: {
    run_id: {
      kind: "text",
      maxLength: 100,
    },
    name: { kind: "text", maxLength: MAX_NAME },
  },
  example: { run_id: "close-the-month-2030-12-02", name: "Close the month" },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  limits: "exempt",
  async plan(input, ctx) {
    const name = input.name.trim();
    if (!name || name.length > MAX_NAME)
      return fail({
        code: "invalid_input",
        message: `name must be 1 to ${MAX_NAME} characters`,
        fix: "Give a short name",
        example: { run_id: input.run_id, name: "Close the month" },
      });
    const known = await ctx.ledger.runOf(input.run_id);
    if (known && (known.name !== name || known.undone))
      return conflict(known.undone ? "This run was undone" : "This run_id has another name");
    return ok({
      ops: { run_id: input.run_id, name },
      preview: [],
      rows: 0,
      summary: `Started ${name}`,
    });
  },
  async apply(ops, ctx) {
    const started = await ctx.ledger.startRun(ops.run_id, ops.name);
    return started.kind === "conflict"
      ? conflict("This run_id has another name")
      : ok({ changeId: null });
  },
});
