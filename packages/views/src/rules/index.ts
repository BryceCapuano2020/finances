import type { View } from "../context.ts";
import { ruleEditor } from "./editor.ts";
import { ruleList } from "./list.ts";
import { rulePage } from "./page.ts";

export const ruleViews: Record<string, View> = { ruleList, ruleEditor, rulePage };
