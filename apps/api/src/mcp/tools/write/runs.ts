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
    "Opens a named run. Pass its run_id on every write of a job. undo_change with the run's session_id reverts it all. Safe to repeat.",
  input: {
    run_id: {
      kind: "text",
      maxLength: 100,
      description: "Letters, digits, . : - _ . Use the job and date",
    },
    name: { kind: "text", maxLength: MAX_NAME, description: "Up to 60 characters" },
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
