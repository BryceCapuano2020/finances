import type { Args } from "@finances/core";

const WRITE_ARGS = {
  dry_run: {
    kind: "boolean",
    optional: true,
    description: "Return the rows it would change and write nothing",
  },
  idempotency_key: {
    kind: "text",
    maxLength: 200,
    optional: true,
    description: "Replaying the same key with the same arguments returns the first result",
  },
  preview_handle: {
    kind: "text",
    maxLength: 200,
    optional: true,
    description: "From a dry run of the same call. Required above 100 rows",
  },
} as const satisfies Args;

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
  summary: { kind: "text" },
  preview_handle: { kind: "text", optional: true },
  expires_at: { kind: "timestamp", optional: true },
  daily_rows_left: { kind: "integer", min: 0 },
} as const satisfies Args;

export const writeInput = (input: Args): Args => ({ ...input, ...WRITE_ARGS });
