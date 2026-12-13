import { type Category, type CategoryConfidence, cleanMerchant, venmoRow } from "@finances/core";

export const initials = (name: string): string => {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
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

export interface RowTitle {
  title: string;
  memo: string | null;
  venmo: boolean;
}

export const rowTitle = (
  tx: { merchant: string; rawDescription: string; notes?: string },
  institution = "",
): RowTitle => {
  const row = venmoRow(tx, institution);
  return row
    ? { title: row.person, memo: row.memo, venmo: true }
    : { title: cleanMerchant(tx.merchant), memo: null, venmo: false };
};
