import type { ToolDef } from "./contract.ts";

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export const validRunId = (value: unknown): boolean =>
  value === undefined || (typeof value === "string" && value.length <= 100 && RUN_ID.test(value));

export const namesAgentRun = (tool: ToolDef): boolean => tool.name !== "undo_sync_run";
