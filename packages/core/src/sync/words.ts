export const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

export const sharedWords = (a: Set<string>, b: Set<string>) =>
  [...a].filter((w) => b.has(w)).length;

export const looselySame = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return !x.size || !y.size || sharedWords(x, y) > 0;
};

export const BANK_WORDS = new Set(
  "ppd ach ccd web id des indn co debit credit card pos purchase payment pmt direct dep deposit payroll online recurring transfer autopay bill".split(
    " ",
  ),
);
