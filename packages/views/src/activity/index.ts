import type { View } from "../context.ts";
import { activityResult } from "./result.ts";
import { activity } from "./screen.ts";

export const activityViews: Record<string, View> = { activity, activityResult };
