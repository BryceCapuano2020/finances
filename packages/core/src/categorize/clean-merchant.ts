const PREFIX = /^(visaconnect|sq\s*\*|tst\s*\*|pos\s+|ach\s+|purchase\s+)\s*/i;

const MASKED = /\s*(?:\(\.{2,3}\d+\)|\bx{2,}\d+\b)/gi;

const ACRONYMS = new Set(["ATM", "ACH", "LLC", "USA", "LP", "INC", "IRA", "HSA", "FSA"]);

const titleCase = (text: string): string =>
  text.replace(/\S+/g, (w) =>
    ACRONYMS.has(w.toUpperCase())
      ? w.toUpperCase()
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
  );

const isUniformCase = (text: string): boolean =>
  text === text.toLowerCase() || text === text.toUpperCase();

export const cleanMerchant = (merchant: string): string => {
  const stripped = merchant.replace(MASKED, "").trim().replace(PREFIX, "").trim();
  if (!stripped) return merchant;
  return isUniformCase(stripped) ? titleCase(stripped) : stripped;
};
