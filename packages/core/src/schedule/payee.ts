import type { Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";

const PROCESSOR = /^\s*(sq|tst|sp|pp|py|gc|in|paypal|google)\s*\*\s*/;
const ENDINGS = new Set(["inc", "llc", "ltd", "co", "corp", "company", "com", "payroll"]);

const words = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export const normalizePayee = (name: string): string => {
  const lower = name.toLowerCase();
  const kept = words(lower.replace(PROCESSOR, "").replace(/#\s*\d+/g, " "));
  const droppable = (word: string) => ENDINGS.has(word) || /^\d+$/.test(word);
  while (kept.length > 1 && droppable(kept.at(-1) ?? "")) kept.pop();
  const plain = kept.every(droppable) ? words(lower) : kept;
  return plain.join(" ");
};

/** A renamed merchant still answers to its original name. */
export const payeeMatches = (payees: string[], t: Transaction): boolean => {
  const known = new Set(payees.map(normalizePayee).filter(Boolean));
  return [sourceMerchantOf(t), t.merchant].some((name) => known.has(normalizePayee(name)));
};
