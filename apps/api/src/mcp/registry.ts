import { TOOL_ORDER, type ToolDef } from "./contract.ts";

export const TOOLS: ToolDef[] = [];

const rank = (name: string) => {
  const i = (TOOL_ORDER as readonly string[]).indexOf(name);
  return i === -1 ? TOOL_ORDER.length : i;
};

export const ordered = (tools: readonly ToolDef[]) =>
  [...tools].sort((a, b) => rank(a.name) - rank(b.name));
