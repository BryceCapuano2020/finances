const WORD = /\bvenmo\b/i;
const NOISE = new Set(["payment", "cashout", "cash", "out", "transfer", "from", "to", "online"]);

const titleCase = (word: string): string =>
  word
    .split(/(['-])/)
    .map((part) =>
      /^[a-z]/i.test(part) ? part[0]?.toUpperCase() + part.slice(1).toLowerCase() : part,
    )
    .join("");

// Banks append ACH details such as "WEB ID: 123" to a line. None of it is a name.
const TRAILER = /\b(?:(?:web|ppd|ccd|tel)\s+id\b|(?:des|indn|co\s+id)\s*:).*$/is;

export const withoutTrailer = (rawDescription: string): string =>
  rawDescription.replace(TRAILER, "").trim();

export const isVenmo = (rawDescription: string): boolean => WORD.test(rawDescription);

export const venmoPerson = (rawDescription: string): string | null => {
  if (!isVenmo(rawDescription)) return null;
  const words = withoutTrailer(rawDescription)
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

const QUOTED = /^(.*?)\s*"(.*)"$/s;

const stripPerson = (text: string, person: string): string => {
  const trimmed = text.trim();
  const lead = trimmed.slice(0, person.length);
  const rest = lead.toLowerCase() === person.toLowerCase() ? trimmed.slice(person.length) : trimmed;
  return rest
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .trim();
};

const memoFor = (tx: VenmoInput, person: string): string | null =>
  [tx.rawDescription, tx.notes ?? ""]
    .map((text) => stripPerson(text, person))
    .find((text) => text !== "" && text.toLowerCase() !== person.toLowerCase()) ?? null;

export const venmoRow = (tx: VenmoInput, institution = ""): VenmoRow | null => {
  if (VENMO_INSTITUTION.test(institution)) {
    const quoted = QUOTED.exec(tx.merchant.trim());
    const person = quoted?.[1] || tx.merchant.trim() || venmoPerson(tx.rawDescription);
    if (!person) return null;
    const memo = quoted?.[2]?.trim() || memoFor(tx, person);
    return { person, memo };
  }
  const person = venmoPerson(tx.rawDescription);
  if (!person) return null;
  const notes = (tx.notes ?? "").trim();
  return { person, memo: notes && notes.toLowerCase() !== person.toLowerCase() ? notes : null };
};
