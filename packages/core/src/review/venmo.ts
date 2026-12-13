const WORD = /\bvenmo\b/i;
const NOISE = new Set(["payment", "cashout", "cash", "out", "transfer", "from", "to", "online"]);

const titleCase = (word: string): string =>
  word
    .split(/(['-])/)
    .map((part) =>
      /^[a-z]/i.test(part) ? part[0]?.toUpperCase() + part.slice(1).toLowerCase() : part,
    )
    .join("");

export const isVenmo = (rawDescription: string): boolean => WORD.test(rawDescription);

export const venmoPerson = (rawDescription: string): string | null => {
  if (!isVenmo(rawDescription)) return null;
  const words = rawDescription
    .replace(WORD, " ")
    .replace(/[*:#]/g, " ")
    .split(/\s+/)
    .filter((w) => /^[a-z][a-z'.-]*$/i.test(w) && !NOISE.has(w.toLowerCase()));
  return words.length === 0 ? null : words.map(titleCase).join(" ");
};

const VENMO_INSTITUTION = /venmo/i;

export interface VenmoRow {
  person: string;
  memo: string | null;
}

interface VenmoInput {
  merchant: string;
  rawDescription: string;
  notes?: string;
}

const memoFor = (tx: VenmoInput, person: string): string | null =>
  [tx.rawDescription, tx.notes ?? ""]
    .map((text) => text.trim())
    .find((text) => text !== "" && text.toLowerCase() !== person.toLowerCase()) ?? null;

export const venmoRow = (tx: VenmoInput, institution = ""): VenmoRow | null => {
  if (VENMO_INSTITUTION.test(institution)) {
    const person = tx.merchant.trim() || venmoPerson(tx.rawDescription);
    return person ? { person, memo: memoFor(tx, person) } : null;
  }
  const person = venmoPerson(tx.rawDescription);
  if (!person) return null;
  const notes = (tx.notes ?? "").trim();
  return { person, memo: notes && notes.toLowerCase() !== person.toLowerCase() ? notes : null };
};
