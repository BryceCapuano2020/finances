const MIN_LENGTH = 4;

/** Lowercase, accents folded: "Zürich" becomes "zurich". Other scripts stay as typed. */
const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Folded text with everything but letters and digits removed, in any script. */
export const squash = (text: string): string => fold(text).replace(/[^\p{L}\p{N}]/gu, "");

const distance = (a: string, b: string): number => {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  return rows[a.length]![b.length]!;
};

const nearWord = (query: string, word: string): boolean => {
  if (query.length < MIN_LENGTH || query[0] !== word[0]) return false;
  const allowed = query.length >= 8 ? 2 : 1;
  return (
    distance(query, word) <= allowed || distance(query, word.slice(0, query.length)) <= allowed
  );
};

export const nearText = (query: string, text: string): boolean =>
  fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .some((word) => nearWord(query, word));
