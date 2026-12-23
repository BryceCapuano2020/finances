import type { View } from "./context.ts";
import { overview } from "./overview/index.ts";

export { type Params, prepare, type View, type ViewContext } from "./context.ts";
export { printView } from "./print.ts";

export const views: Record<string, View> = { overview };
