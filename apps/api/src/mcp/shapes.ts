import type { Args } from "@finances/core";

const WRITE_ARGS = {
  dry_run: {
    kind: "boolean",
    optional: true,
    description: "Preview only, writes nothing",
  },
  idempotency_key: {
    kind: "text",
    maxLength: 200,
    optional: true,
    description: "A replay returns the first result",
  },
  preview_handle: {
    kind: "text",
    maxLength: 200,
    optional: true,
    description: "From a dry run. Needed above 100 rows",
  },
} as const satisfies Args;

const RUN_ID_ARG = {
  kind: "text",
  maxLength: 100,
  optional: true,
  description: "A run from start_run",
} as const satisfies Args[string];

export const WRITE_RESULT = {
  change_id: { kind: "id", nullable: true },
  dry_run: { kind: "boolean" },
  rows_changed: { kind: "integer", min: 0 },
  rows: {
    kind: "list",
    of: {
      kind: "object",
      fields: {
        entity: { kind: "text" },
        entity_id: { kind: "text" },
        field: { kind: "text" },
        before: { kind: "any" },
        after: { kind: "any" },
        label: { kind: "text", optional: true },
      },
    },
  },
  more_rows: { kind: "integer", min: 0 },
  report: { kind: "list", of: { kind: "any" }, optional: true, description: "Per-pair results" },
  summary: { kind: "text" },
  preview_handle: { kind: "text", optional: true },
  expires_at: { kind: "timestamp", optional: true },
  daily_rows_left: { kind: "integer", min: 0 },
} as const satisfies Args;

export const writeInput = (input: Args): Args => ({
  ...input,
  ...WRITE_ARGS,
  run_id: input.run_id ?? RUN_ID_ARG,
});
