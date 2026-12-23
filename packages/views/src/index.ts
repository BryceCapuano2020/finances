import type { View } from "./context.ts";

export { type Params, prepare, type View, type ViewContext } from "./context.ts";
export { printView } from "./print.ts";

export const views: Record<string, View> = {};
