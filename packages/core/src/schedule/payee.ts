import type { Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";

const PROCESSOR = /^\s*(sq|tst|sp|pp|py|gc|in|paypal|google)\s*\*\s*/;
const ENDINGS = new Set(["inc", "llc", "ltd", "co", "corp", "company", "com", "payroll"]);

const words = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Matching asks about the same few thousand names over and over.
const MOST_REMEMBERED = 20_000;
const remembered = new Map<string, string>();

const normalized = (name: string): string => {
  const lower = name.toLowerCase();
  const kept = words(lower.replace(PROCESSOR, "").replace(/#\s*\d+/g, " "));
  const droppable = (word: string) => ENDINGS.has(word) || /^\d+$/.test(word);
  while (kept.length > 1 && droppable(kept.at(-1) ?? "")) kept.pop();
  const plain = kept.every(droppable) ? words(lower) : kept;
  return plain.join(" ");
};

export const normalizePayee = (name: string): string => {
  const known = remembered.get(name);
  if (known !== undefined) return known;
  if (remembered.size >= MOST_REMEMBERED) remembered.clear();
  const value = normalized(name);
  remembered.set(name, value);
  return value;
};

const sets = new WeakMap<readonly string[], Set<string>>();

// Payee lists are replaced, never changed in place, so each is read once.
const knownIn = (payees: string[]): Set<string> => {
  const found = sets.get(payees);
  if (found) return found;
  const known = new Set(payees.map(normalizePayee).filter(Boolean));
  sets.set(payees, known);
  return known;
};

export const knownPayees = (payees: string[]): Set<string> => knownIn(payees);

export const namesOf = (t: Transaction): string[] =>
  [normalizePayee(sourceMerchantOf(t)), normalizePayee(t.merchant)].filter(Boolean);

/** A renamed merchant still answers to its original name. */
export const payeeMatches = (payees: string[], t: Transaction): boolean => {
  const known = knownIn(payees);
  return known.has(normalizePayee(sourceMerchantOf(t))) || known.has(normalizePayee(t.merchant));
};
