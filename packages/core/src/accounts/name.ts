import type { Account } from "../domain.ts";

type NameInput = Pick<Account, "name" | "institution" | "type"> &
  Partial<Pick<Account, "mask" | "officialName" | "userName">>;

const MASK_SUFFIX = /[\s\-–]*[(]?(?:x{2,}|\*{2,}|…|\.{3}|#)?\s*\d{4}[)]?$/i;

const clean = (text: string): string => text.replace(MASK_SUFFIX, "").replace(/\s+/g, " ").trim();

export const accountDisplayName = (a: NameInput): string => {
  const owner = a.userName?.trim();
  if (owner) return owner;
  const product = clean(a.name) || clean(a.officialName ?? "") || a.institution;
  const banking = a.type === "cash" || a.type === "credit";
  const base = banking && a.mask ? a.institution : product;
  return a.mask ? `${base} ${a.mask}` : base;
};
