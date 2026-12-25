import { replacementFigures, type WholeFigures } from "@finances/core";
export interface BriefRow {
  id: string;
  date: string;
  amountCents: number;
  merchant: string;
}

export interface LikelyPair {
  plaid_id: string;
  monarch_id: string;
  bank: BriefRow | null;
  ledger: BriefRow | null;
}

type AccountMatch =
  | { kind: "sure"; plaid: string; monarch: string }
  | { kind: "ambiguous"; plaid: string; candidates: { id: string; name: string }[] }
  | { kind: "new"; plaid: string };

export type FigureKey = "sure" | "likely" | "onlyIngot" | "onlyBank" | "added";

export interface ReviewAccount {
  plaidAccount: string;
  name: string;
  type: string;
  mask: string | null;
  match: AccountMatch;
  monarchAccount: string | null;
  adopted: { sure: number; likely: LikelyPair[] };
  unmatched: { plaid: number; monarch: number; plaidRows: BriefRow[]; monarchRows: BriefRow[] };
  figures: { key: FigureKey; count: number }[];
  tieOut: { account: string; ties: boolean; difference_cents: number } | null;
  cents?: number | null;
}

export interface LinkPreview {
  itemId: string;
  status: string;
  accounts: ReviewAccount[];
  netWorthCents?: number;
  earlierCents?: Record<string, number | null>;
  wholes?: {
    id: string;
    name: string;
    cents: number;
    since: string | null;
    counted: { name: string; cents: number; on: string }[];
  }[];
}

export type Picks = Record<string, string | null | undefined>;

export interface Option {
  label: string;
  value: string | null;
}

const NEW_ACCOUNT = "New account";

export const waitsForBank = (preview: LinkPreview, a: ReviewAccount): boolean =>
  Boolean(preview.wholes?.length) && a.type === "investment" && a.cents === null;

export const initialPicks = (accounts: ReviewAccount[], held: string[] = []): Picks =>
  Object.fromEntries(
    accounts.map((a) => [
      a.plaidAccount,
      held.includes(a.plaidAccount) || a.match.kind === "new"
        ? null
        : a.match.kind === "sure"
          ? a.match.monarch
          : undefined,
    ]),
  );

export const optionsFor = (
  account: ReviewAccount,
  nameOf: (id: string) => string | undefined,
): Option[] => {
  const fresh: Option = { label: NEW_ACCOUNT, value: null };
  const { match } = account;
  if (match.kind === "new") return [fresh];
  const picks =
    match.kind === "sure"
      ? [{ id: match.monarch, name: nameOf(match.monarch) ?? account.name }]
      : match.candidates;
  return [...picks.map((c) => ({ label: c.name, value: c.id })), fresh];
};

export const missingPicks = (picks: Picks): number =>
  Object.values(picks).filter((p) => p === undefined).length;

export interface Replaced {
  parts: Record<string, string>;
  chosenAll: ReadonlySet<string>;
  finished?: string[];
  none?: ReadonlySet<string>;
}

export const NOTHING_REPLACED: Replaced = { parts: {}, chosenAll: new Set() };

export const replacementView = (preview: LinkPreview, picks: Picks, replaced: Replaced) => {
  const matched = new Set(Object.values(picks));
  const { parts, chosenAll } = replaced;
  const offered = (preview.wholes ?? []).filter((whole) => !matched.has(whole.id));
  const figures = replacementFigures({
    netWorthCents: preview.netWorthCents ?? 0,
    wholes: offered,
    accounts: preview.accounts.map((a) => ({
      id: a.plaidAccount,
      cents: a.cents ?? null,
      insteadOfCents: preview.earlierCents?.[picks[a.plaidAccount] ?? ""] ?? 0,
    })),
    parts,
    chosenAll,
  });
  const investments = preview.accounts.filter((a) => a.type === "investment");
  const cards = offered.map((whole) => ({
    ...whole,
    ...(figures.wholes[whole.id] as WholeFigures),
    all: chosenAll.has(whole.id),
    none: Boolean(replaced.none?.has(whole.id)),
    lines: investments.map((a) => ({
      id: a.plaidAccount,
      name: a.name,
      cents: a.cents ?? null,
      checked: parts[a.plaidAccount] === whole.id,
      elsewhere: (parts[a.plaidAccount] ?? whole.id) !== whole.id,
    })),
  }));
  const finished = cards.filter((c) => c.removed).map((c) => c.id);
  const unanswered = cards.some((c) => !c.none && !c.lines.some((line) => line.checked));
  return { cards, unanswered, netWorth: figures.netWorth, replaced: { ...replaced, finished } };
};

export const tickPart = (
  picks: Picks,
  { parts, chosenAll, none }: Replaced,
  account: string,
  whole: string,
) => {
  const { [account]: had, ...rest } = parts;
  const answered = new Set(none);
  answered.delete(whole);
  if (had) return { picks, replaced: { parts: rest, chosenAll, none: answered } };
  const cleared = Object.fromEntries(
    Object.entries(picks).map(([id, pick]) => [id, id === account || pick === whole ? null : pick]),
  );
  const next = { parts: { ...rest, [account]: whole }, chosenAll, none: answered };
  return { picks: cleared, replaced: next };
};

export const tickNone = ({ parts, chosenAll, none }: Replaced, whole: string): Replaced => {
  const next = new Set(none);
  if (next.delete(whole)) return { parts, chosenAll, none: next };
  next.add(whole);
  const kept = Object.entries(parts).filter(([, of]) => of !== whole);
  return { parts: Object.fromEntries(kept), chosenAll, none: next };
};

export const untickFor = (
  { parts, chosenAll, none = new Set() }: Replaced,
  account: string,
  pick: string | null,
): Replaced => ({
  parts: Object.fromEntries(
    Object.entries(parts).filter(([id, whole]) => !pick || (id !== account && whole !== pick)),
  ),
  chosenAll,
  none,
});

export const confirmBody = (
  picks: Picks,
  accepted: ReadonlySet<string>,
  { parts, finished = [] }: Replaced = NOTHING_REPLACED,
) => {
  const taken = new Set(Object.values(picks));
  const chosen = Object.entries(parts).filter(
    ([account, whole]) => picks[account] === null && !taken.has(whole),
  );
  const closed = finished.filter((id) => chosen.some(([, whole]) => whole === id));
  return {
    matches: Object.fromEntries(
      Object.entries(picks).map(([account, pick]) => [account, pick ?? null]),
    ),
    likelyAccepted: [...accepted],
    ...(chosen.length > 0 && { parts: Object.fromEntries(chosen) }),
    ...(closed.length > 0 && { finished: closed }),
  };
};

export type AccountTag = "sure" | "new" | "picked" | "pick";

export const accountTag = (account: ReviewAccount, pick: string | null | undefined): AccountTag => {
  if (pick === undefined) return "pick";
  if (pick === null) return "new";
  return account.match.kind === "sure" ? "sure" : "picked";
};

export const TAG_LABELS: Record<AccountTag, string> = {
  sure: "Matched",
  new: "New",
  picked: "Matched",
  pick: "Pick one",
};

export const FIGURE_LABELS: Record<FigureKey, string> = {
  sure: "Matched",
  likely: "Likely",
  onlyIngot: "Only in Ingot",
  onlyBank: "Only at bank",
  added: "Added",
};

export const footerText = (missing: number): string =>
  missing > 0 ? `${missing} to pick` : "Ready";

export const rowTotal = (a: ReviewAccount): number =>
  a.adopted.sure + a.adopted.likely.length + a.unmatched.plaid + a.unmatched.monarch;

export const defaultAccepted = (accounts: ReviewAccount[]): Set<string> =>
  new Set(accounts.flatMap((a) => a.adopted.likely.map((p) => p.plaid_id)));

export const rowName = (row: BriefRow | null | undefined): string => row?.merchant ?? "";

export const newestFirst = <T>(items: T[], dateOf: (item: T) => string): T[] =>
  [...items].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));

export const likelyDate = (p: LikelyPair): string => p.bank?.date ?? p.ledger?.date ?? "";
