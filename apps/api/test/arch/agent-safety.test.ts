import { describe, it } from "vitest";

const PENDING = "skipped until the MCP server PR, see docs/adr/0001-objects-commands-and-agents.md";

describe(`safe agents (${PENDING})`, () => {
  it.todo("refuses every write tool on a read-only grant, one case per tool");
  it.todo("checks the scope inside each command, not only at the /mcp edge");
  it.todo("sets readOnlyHint, destructiveHint, idempotentHint and openWorldHint on every tool");
  it.todo("replays a call with the same idempotency key and refuses that key with other input");
  it.todo("answers 409 stale when the expected before values no longer match");
  it.todo("writes nothing when a compare-and-set check fails inside the D1 batch");
});

describe(`stable contract (${PENDING})`, () => {
  it.todo(
    "matches the snapshot of tool names, order and schemas in apps/api/src/mcp/contract.json",
  );
  it.todo("needs a contract version bump for a breaking schema change");
});
