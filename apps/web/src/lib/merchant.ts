import { type Category, type CategoryConfidence, venmoPerson } from "@finances/core";

export const initials = (name: string): string => {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
};

export const needsCheck = (confidence: CategoryConfidence | undefined): boolean =>
  confidence === "low" || confidence === "unknown";

export const filterCategories = (categories: Category[], text: string): Category[] => {
  const q = text.trim().toLowerCase();
  return categories.filter(
    (c) => !c.disabled && (!q || `${c.name} ${c.group}`.toLowerCase().includes(q)),
  );
};

export const rowTitle = (tx: {
  merchant: string;
  rawDescription: string;
}): { title: string; venmo: boolean } => {
  const person = venmoPerson(tx.rawDescription);
  return person ? { title: person, venmo: true } : { title: tx.merchant, venmo: false };
};
