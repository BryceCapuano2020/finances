import { validateArgs } from "@finances/core";
import type { ReadToolDef } from "../../src/mcp/contract.ts";

export const validateOutput = (tool: ReadToolDef<never, unknown>, data: unknown) => {
  const checked = validateArgs(tool.output, data);
  return checked.ok ? null : checked.error;
};
