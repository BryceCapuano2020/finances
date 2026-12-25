import type { ToolDef } from "../../contract.ts";
import { addTransactionTool } from "./add-transaction.ts";
import { saveSavedFilterTool } from "./filters.ts";
import { importStatementTool } from "./import.ts";
import {
  createAccountTool,
  decideTool,
  deleteAccountTool,
  deleteItemTool,
  saveCategoryTool,
  saveTagTool,
  setBalanceTool,
  setBillTool,
  setPlanTool,
  setPreferencesTool,
  updateAccountTool,
} from "./items.ts";
import { mergeCategoriesTool } from "./merge.ts";
import { mergeAccountsTool, mergeTransactionsTool } from "./merge-rows.ts";
import { saveRuleTool } from "./rules.ts";
import { applyRulesTool, reorderRulesTool } from "./rules-bulk.ts";
import { startRunTool } from "./runs.ts";
import {
  decideScheduleEntryTool,
  deleteScheduleEntryTool,
  saveScheduleEntryTool,
} from "./schedule.ts";
import {
  deleteTransactionsTool,
  linkTransactionsTool,
  splitTransactionTool,
  updateTransactionsTool,
} from "./transactions.ts";
import { undoChangeTool } from "./undo.ts";

export const WRITE_TOOLS = [
  startRunTool,
  updateTransactionsTool,
  splitTransactionTool,
  linkTransactionsTool,
  deleteTransactionsTool,
  saveRuleTool,
  reorderRulesTool,
  applyRulesTool,
  setPlanTool,
  saveCategoryTool,
  mergeCategoriesTool,
  saveTagTool,
  saveSavedFilterTool,
  addTransactionTool,
  createAccountTool,
  deleteAccountTool,
  setBalanceTool,
  updateAccountTool,
  decideTool,
  setBillTool,
  saveScheduleEntryTool,
  decideScheduleEntryTool,
  deleteScheduleEntryTool,
  importStatementTool,
  deleteItemTool,
  undoChangeTool,
  setPreferencesTool,
  mergeTransactionsTool,
  mergeAccountsTool,
] as ToolDef[];
