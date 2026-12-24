import type { View } from "../context.ts";
import { ruleEditor } from "./editor.ts";
import { ruleList } from "./list.ts";

export const ruleViews: Record<string, View> = { ruleList, ruleEditor };
