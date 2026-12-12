import type { PaybackLink, Transaction } from "@finances/core";
import { postJson } from "../../api.ts";

export { paybackCandidates, type ReviewItem, reviewQueue } from "@finances/core";

export type ReviewTransaction = Transaction;

export const createPaybackLink = (chargeId: string, paybackId: string): Promise<PaybackLink> =>
  postJson<PaybackLink>("/api/payback-links", { chargeId, paybackId });
