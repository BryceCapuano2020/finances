const PREFIX = /^(visaconnect|sq\s*\*|tst\s*\*|pos\s+|ach\s+|purchase\s+)\s*/i;

const titleCase = (text: string): string =>
  text.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

const isUniformCase = (text: string): boolean =>
  text === text.toLowerCase() || text === text.toUpperCase();

export const cleanMerchant = (merchant: string): string => {
  const stripped = merchant.trim().replace(PREFIX, "").trim();
  if (!stripped) return merchant;
  return isUniformCase(stripped) ? titleCase(stripped) : stripped;
};
