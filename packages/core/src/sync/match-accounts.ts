import type { AccountMatch, MatchableAccount } from "./types.ts";
import { sharedWords, words } from "./words.ts";

const MASK = /(?:\.{2,}|•+|\bx|\*+)\s*(\d{4})\)?\s*$/i;
const GENERIC = new Set(["bank", "the", "and", "financial", "national", "association"]);

export const maskOf = (account: MatchableAccount): string | null =>
  account.mask ?? account.name.match(MASK)?.[1] ?? null;

const institutionWords = (account: MatchableAccount) =>
  new Set([...words(account.institution)].filter((w) => !GENERIC.has(w)));

// "U.S. Bank" and "TD Bank" have no words left, so the whole name is compared too.
const institutionKey = (account: MatchableAccount) =>
  account.institution.toLowerCase().replace(/[^a-z0-9]/g, "");

const sameInstitution = (a: MatchableAccount, b: MatchableAccount) =>
  institutionKey(a) === institutionKey(b) ||
  sharedWords(institutionWords(a), institutionWords(b)) > 0;

const sameMask = (a: MatchableAccount, b: MatchableAccount) => {
  const mask = maskOf(a);
  return mask !== null && mask === maskOf(b);
};

// An import can leave the type as "other". The last four digits then have to vouch for it.
const sameKind = (plaid: MatchableAccount, monarch: MatchableAccount) =>
  plaid.type === monarch.type || (monarch.type === "other" && sameMask(plaid, monarch));

const fits = (plaid: MatchableAccount, monarch: MatchableAccount) =>
  sameKind(plaid, monarch) &&
  sameInstitution(plaid, monarch) &&
  (!maskOf(plaid) || !maskOf(monarch) || sameMask(plaid, monarch));

const ranked = (plaid: MatchableAccount, candidates: MatchableAccount[]) => {
  const mask = maskOf(plaid);
  const name = words(plaid.name);
  const score = (m: MatchableAccount) =>
    [
      m.unlisted && sameMask(plaid, m) ? 0 : 1,
      mask && maskOf(m) === mask ? 0 : 1,
      -sharedWords(name, words(m.name)),
      Math.abs(m.balance_cents - plaid.balance_cents),
    ] as const;
  return [...candidates].sort((x, y) => {
    const [a, b] = [score(x), score(y)];
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || x.id.localeCompare(y.id);
  });
};

const settled = (plaid: MatchableAccount, candidates: MatchableAccount[]) => {
  const [only] = candidates;
  if (candidates.length === 1) return only?.unlisted && !sameMask(plaid, only) ? undefined : only;
  const mask = maskOf(plaid);
  const masked = mask ? candidates.filter((m) => maskOf(m) === mask) : [];
  return masked.length === 1 ? masked[0] : undefined;
};

export const matchAccounts = (
  plaid: MatchableAccount[],
  monarch: MatchableAccount[],
): AccountMatch[] => {
  const options = plaid.map((p) => {
    const fitting = monarch.filter((m) => fits(p, m));
    // The two sources can name one bank differently. These are asked about, never picked.
    const possible = monarch.filter((m) => !m.unlisted && sameKind(p, m) && !fits(p, m));
    return { fitting: ranked(p, fitting), possible: ranked(p, possible) };
  });
  const picks = plaid.map((p, i) => settled(p, options[i]?.fitting ?? [])?.id);
  const claimed = (id: string) => picks.filter((x) => x === id).length;
  return plaid.map((p, i): AccountMatch => {
    const { fitting = [], possible = [] } = options[i] ?? {};
    const candidates = [...fitting, ...possible].map((m) => m.id);
    const pick = picks[i];
    if (pick && claimed(pick) === 1) return { kind: "sure", plaid: p.id, monarch: pick };
    return candidates.length
      ? { kind: "ambiguous", plaid: p.id, candidates }
      : { kind: "new", plaid: p.id };
  });
};

const resembles = (plaid: MatchableAccount, monarch: MatchableAccount) =>
  fits(plaid, monarch) ||
  (!monarch.unlisted && sameKind(plaid, monarch) && sameMask(plaid, monarch));

export const importedTwins = (
  arriving: MatchableAccount[],
  earlier: MatchableAccount[],
  open: MatchableAccount[],
): string[] =>
  arriving
    .filter(
      (a) =>
        earlier.some((m) => resembles(a, m)) || open.some((m) => !m.unlisted && sameKind(a, m)),
    )
    .map((a) => a.id);
