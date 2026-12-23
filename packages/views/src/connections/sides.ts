import { cleanMerchant, type DuplicatePair, type DuplicateSide } from "@finances/core";

const NAMES: Record<string, string> = {
  merchant: "name",
  count_as_spending: "Exclude",
  reviewed_kept: "Bank review stays",
};

export const carried = (field: string) => {
  const key = field.replace("_kept", "");
  const name = NAMES[field] ?? NAMES[key] ?? key;
  if (name.startsWith("Bank")) return name;
  if (key !== field) return `Bank ${name} stay${name === "notes" ? "" : "s"}`;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
};

export const sideTitle = (side: DuplicateSide): string => cleanMerchant(side.merchant);

export const sidesDiffer = ({ keep, remove }: DuplicatePair): boolean =>
  keep.date !== remove.date || sideTitle(keep) !== sideTitle(remove);
