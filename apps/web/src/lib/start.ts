import { type FirstRun, firstRunOf } from "@finances/core";
import { coreSnapshot, type Snapshot } from "./merchant.ts";
import type { PlaidItem } from "./plaid.ts";

/** Which first-run screen a person needs, or none. An unread bank list never counts as empty. */
export const startOf = (data: {
  snapshot: Snapshot;
  plaidItems: PlaidItem[];
  plaidItemsFailed?: boolean | undefined;
}): FirstRun | null =>
  firstRunOf(coreSnapshot(data.snapshot), data.plaidItemsFailed ? null : data.plaidItems.length);
