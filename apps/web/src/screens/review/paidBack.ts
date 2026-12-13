import type { PaybackLink } from "@finances/core";
import { paybackFor, paybackNet } from "../../lib/paybacks.ts";
import type { ReviewTransaction } from "./contract.ts";

export const paidBackCents = (
  tx: ReviewTransaction,
  links: PaybackLink[],
  byId: Map<string, ReviewTransaction>,
): number | null =>
  tx.amountCents > 0
    ? paybackFor(tx, links)
      ? tx.amountCents
      : null
    : (paybackNet(tx, links, byId)?.paybackCents ?? null);
