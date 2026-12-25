import type { Account } from "../domain.ts";

type NameInput = Pick<Account, "name" | "institution" | "type"> &
  Partial<Pick<Account, "mask" | "officialName" | "userName">>;

const MASK_SUFFIX = /[\s\-–]*[(]?(?:x{2,}|\*{2,}|…|\.{3}|#)?\s*\d{4}[)]?$/i;
const PAREN_MASK = /\s*\(\s*(?:\.{3}|…|x+|\*+)\s*([a-z0-9]{4})\s*\)\s*$/i;
const PLAIN_MASK = /\s((?!(?:401[ak]|403b|457b)$)(?=[a-z]*\d)[a-z0-9]{4})$/i;
const YEAR_END = /\s((?:19|20)\d\d)$/;
const IMPORT_TAG = /\s*\(from [^)]*\)\s*$/i;
const PRODUCT_WORDS = new Set([
  "roth",
  "ira",
  "401k",
  "403b",
  "brokerage",
  "checking",
  "savings",
  "hsa",
  "529",
  "credit",
]);
const ACRONYMS = new Set(["ira", "hsa", "etf", "sep", "cd", "401k", "403b", "llc"]);
const VENMO = /venmo/i;

const titleCase = (text: string): string =>
  text === text.toUpperCase()
    ? text
        .toLowerCase()
        .replace(/[a-z0-9']+/g, (w) =>
          ACRONYMS.has(w) ? w.toUpperCase() : (w[0]?.toUpperCase() ?? "") + w.slice(1),
        )
    : text;

const dropHolder = (text: string, institution: string): string => {
  const words = text.split(" ");
  const at = words.findIndex((w) => PRODUCT_WORDS.has(w.toLowerCase()));
  if (at < 2 || at > 3) return text;
  const known = institution.toLowerCase();
  const holder = words.slice(0, at);
  return holder.some((w) => known.includes(w.toLowerCase())) ? text : words.slice(at).join(" ");
};

const withoutDigits = (text: string, mask: string | null | undefined): string => {
  const bare = text.replace(IMPORT_TAG, "").replace(PAREN_MASK, "");
  const endsInYear = (t: string) => {
    const year = YEAR_END.exec(t)?.[1];
    return Boolean(mask && year && year !== mask);
  };
  if (endsInYear(bare)) return bare;
  const cut = bare.replace(PLAIN_MASK, "");
  return endsInYear(cut) ? cut : cut.replace(MASK_SUFFIX, "");
};

const clean = (text: string, institution: string, mask: string | null | undefined): string =>
  dropHolder(titleCase(withoutDigits(text, mask).replace(/\s+/g, " ").trim()), institution);

export const accountMask = (a: Pick<Account, "name" | "mask">): string | undefined => {
  const bare = a.name.replace(IMPORT_TAG, "");
  return a.mask || PAREN_MASK.exec(bare)?.[1] || PLAIN_MASK.exec(bare)?.[1] || undefined;
};

export const accountDisplayName = (a: NameInput): string => {
  const owner = a.userName?.trim();
  if (owner) return owner;
  if (VENMO.test(a.institution)) return "Venmo";
  const mask = accountMask(a);
  const product =
    clean(a.name, a.institution, a.mask) || clean(a.officialName ?? "", a.institution, a.mask);
  const banking = a.type === "cash" || a.type === "credit";
  const base = banking && mask ? a.institution : product || a.institution;
  return mask ? `${base} ${mask}` : base;
};

export const accountRowName = (a: NameInput): string => {
  const mask = accountMask(a);
  const banking = a.type === "cash" || a.type === "credit";
  if (a.userName?.trim() || VENMO.test(a.institution) || !banking || !mask) {
    return accountDisplayName(a);
  }
  const product =
    clean(a.name, a.institution, a.mask) || clean(a.officialName ?? "", a.institution, a.mask);
  return `${product || a.institution} ${mask}`;
};

export const matchName = (a: Account): string => (a.sourceName ?? a.name).toLowerCase();
