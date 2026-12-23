import type { View } from "./context.ts";
import { overview } from "./overview/index.ts";
import { review } from "./review/index.ts";
import { transaction } from "./transaction.ts";
import { transactions } from "./transactions.ts";

export { type Params, prepare, type View, type ViewContext } from "./context.ts";
export { printView } from "./print.ts";

export const views: Record<string, View> = { overview, transactions, transaction, review };
