const PREFIX = /^(visaconnect|sq\s*\*|tst\s*\*|pos\s+|ach\s+|purchase\s+)\s*/i;

const MASKED = /\s*(?:\(\.{2,3}\d+\)|\bx{2,}\d+\b)/gi;

const ACRONYMS = new Set(["ATM", "ACH", "LLC", "USA", "LP", "INC", "IRA", "HSA", "FSA"]);

const SMALL_WORDS = new Set(["to", "of", "at", "and", "from", "for", "in", "on", "the", "a"]);

const titleCase = (text: string): string =>
  text.replace(/\S+/g, (w, offset: number) => {
    const lower = w.toLowerCase();
    if (ACRONYMS.has(w.toUpperCase())) return w.toUpperCase();
    if (offset > 0 && SMALL_WORDS.has(lower)) return lower;
    return w.charAt(0).toUpperCase() + lower.slice(1);
  });

const isUniformCase = (text: string): boolean =>
  text === text.toLowerCase() || text === text.toUpperCase();

export const cleanMerchant = (merchant: string): string => {
  const stripped = merchant.replace(MASKED, "").trim().replace(PREFIX, "").trim();
  if (!stripped) return merchant;
  return isUniformCase(stripped) ? titleCase(stripped) : stripped;
};
