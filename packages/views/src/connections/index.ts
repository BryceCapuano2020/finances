import type { View } from "../context.ts";
import { duplicates } from "./duplicates.ts";
import { linkReview } from "./link-review.ts";
import { connections } from "./list.ts";

export const connectionViews: Record<string, View> = { connections, duplicates, linkReview };
