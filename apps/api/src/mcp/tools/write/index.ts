import type { ToolDef } from "../../contract.ts";
import { importStatementTool } from "./import.ts";
import {
  decideTool,
  deleteItemTool,
  saveCategoryTool,
  saveGoalTool,
  saveTagTool,
  setPlanTool,
  setPreferencesTool,
  updateAccountTool,
} from "./items.ts";
import { saveRuleTool } from "./rules.ts";
import { linkTransactionsTool, updateTransactionsTool } from "./transactions.ts";
import { undoChangeTool } from "./undo.ts";

export const WRITE_TOOLS = [
  updateTransactionsTool,
  linkTransactionsTool,
  saveRuleTool,
  setPlanTool,
  saveCategoryTool,
  saveTagTool,
  saveGoalTool,
  updateAccountTool,
  decideTool,
  importStatementTool,
  deleteItemTool,
  undoChangeTool,
  setPreferencesTool,
] as ToolDef[];
