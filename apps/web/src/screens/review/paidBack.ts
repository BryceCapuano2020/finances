import type { PaybackLink, Transaction } from "@finances/core";
import { paidBackCents as shared } from "@finances/views/review/actions";
import { coreTransaction } from "../../lib/merchant.ts";
import type { ReviewTransaction } from "./contract.ts";

export const paidBackCents = (
  tx: ReviewTransaction,
  links: PaybackLink[],
  byId: Map<string, ReviewTransaction>,
): number | null => shared(coreTransaction(tx), links, byId as unknown as Map<string, Transaction>);
