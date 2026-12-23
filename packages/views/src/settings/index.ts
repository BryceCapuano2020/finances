import type { View } from "../context.ts";
import { agentCap, agents } from "./agents.ts";
import { syncStatus } from "./sync.ts";

export const settingsViews: Record<string, View> = { agentCap, agents, syncStatus };
