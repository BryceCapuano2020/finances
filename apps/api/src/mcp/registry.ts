import { TOOL_ORDER, type ToolDef } from "./contract.ts";
import { DATA_TOOLS } from "./tools/data/export.ts";
import { PLAID_TOOLS } from "./tools/plaid/index.ts";
import { READ_TOOLS } from "./tools/read/index.ts";
import { WRITE_TOOLS } from "./tools/write/index.ts";

export const TOOLS: ToolDef[] = [
  ...(READ_TOOLS as readonly ToolDef[]),
  ...WRITE_TOOLS,
  ...PLAID_TOOLS,
  ...DATA_TOOLS,
];

const rank = (name: string) => {
  const i = (TOOL_ORDER as readonly string[]).indexOf(name);
  return i === -1 ? TOOL_ORDER.length : i;
};

export const ordered = (tools: readonly ToolDef[]) =>
  [...tools].sort((a, b) => rank(a.name) - rank(b.name));
