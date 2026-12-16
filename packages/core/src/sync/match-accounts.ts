import type { AccountMatch, MatchableAccount } from "./types.ts";
import { sharedWords, words } from "./words.ts";

const MASK = /(?:\.{2,}|•+|\bx|\*+)\s*(\d{4})\)?\s*$/i;
const GENERIC = new Set(["bank", "the", "and", "financial", "national", "association"]);

export const maskOf = (account: MatchableAccount): string | null =>
  account.mask ?? account.name.match(MASK)?.[1] ?? null;

const institutionWords = (account: MatchableAccount) =>
  new Set([...words(account.institution)].filter((w) => !GENERIC.has(w)));

const fits = (plaid: MatchableAccount, monarch: MatchableAccount) => {
  const [a, b] = [maskOf(plaid), maskOf(monarch)];
  return (
    plaid.type === monarch.type &&
    sharedWords(institutionWords(plaid), institutionWords(monarch)) > 0 &&
    (!a || !b || a === b)
  );
};

const ranked = (plaid: MatchableAccount, candidates: MatchableAccount[]) => {
  const mask = maskOf(plaid);
  const name = words(plaid.name);
  const score = (m: MatchableAccount) =>
    [
      mask && maskOf(m) === mask ? 0 : 1,
      -sharedWords(name, words(m.name)),
      Math.abs(m.balance_cents - plaid.balance_cents),
    ] as const;
  return [...candidates].sort((x, y) => {
    const [a, b] = [score(x), score(y)];
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || x.id.localeCompare(y.id);
  });
};

const settled = (plaid: MatchableAccount, candidates: MatchableAccount[]) => {
  if (candidates.length === 1) return candidates[0];
  const mask = maskOf(plaid);
  const masked = mask ? candidates.filter((m) => maskOf(m) === mask) : [];
  return masked.length === 1 ? masked[0] : undefined;
};

export const matchAccounts = (
  plaid: MatchableAccount[],
  monarch: MatchableAccount[],
): AccountMatch[] => {
  const options = plaid.map((p) =>
    ranked(
      p,
      monarch.filter((m) => fits(p, m)),
    ),
  );
  const picks = plaid.map((p, i) => settled(p, options[i] ?? [])?.id);
  const claimed = (id: string) => picks.filter((x) => x === id).length;
  return plaid.map((p, i): AccountMatch => {
    const candidates = (options[i] ?? []).map((m) => m.id);
    const pick = picks[i];
    if (pick && claimed(pick) === 1) return { kind: "sure", plaid: p.id, monarch: pick };
    return candidates.length
      ? { kind: "ambiguous", plaid: p.id, candidates }
      : { kind: "new", plaid: p.id };
  });
};

export const nothingToMatch = (plaid: MatchableAccount[], monarch: MatchableAccount[]): boolean =>
  matchAccounts(plaid, monarch).every((m) => m.kind === "new");
