import type { Snapshot } from "@finances/core";
import type { View } from "./context.ts";

export const printView = (
  views: Record<string, View>,
  [household, today, name, params = "{}"]: string[],
  read: (path: string) => string,
): string => {
  const view = name !== undefined && Object.hasOwn(views, name) ? views[name] : undefined;
  if (!household || !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") || !view)
    throw new Error(
      `Usage: print-view <household.json> <yyyy-mm-dd> <${Object.keys(views).join("|")}> [params json]`,
    );
  const snapshot = JSON.parse(read(household)) as Snapshot;
  return JSON.stringify(view({ snapshot, today: today as string }, JSON.parse(params)), null, 2);
};
