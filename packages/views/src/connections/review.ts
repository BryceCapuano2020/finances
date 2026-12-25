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
  balanceMissing?: boolean;
}

export interface LinkPreview {
  itemId: string;
  status: string;
  accounts: ReviewAccount[];
  wholes?: { id: string; name: string }[];
}

export type Picks = Record<string, string | null | undefined>;

export interface Option {
  label: string;
  value: string | null;
}

const NEW_ACCOUNT = "New account";

export const initialPicks = (accounts: ReviewAccount[]): Picks =>
  Object.fromEntries(
    accounts.map((a) => [
      a.plaidAccount,
      a.match.kind === "sure" ? a.match.monarch : a.match.kind === "new" ? null : undefined,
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
  finished: ReadonlySet<string>;
}

const NOTHING_REPLACED: Replaced = { parts: {}, finished: new Set() };

export const replaceable = (preview: LinkPreview, picks: Picks, { parts, finished }: Replaced) => {
  const matched = new Set(Object.values(picks));
  const fresh = preview.accounts.filter(
    (a) => a.type === "investment" && picks[a.plaidAccount] === null,
  );
  return (preview.wholes ?? [])
    .filter((whole) => !matched.has(whole.id))
    .map((whole) => {
      const accounts = fresh
        .filter((a) => (parts[a.plaidAccount] ?? whole.id) === whole.id)
        .map((a) => ({
          id: a.plaidAccount,
          name: a.name,
          checked: parts[a.plaidAccount] === whole.id,
          waits: Boolean(a.balanceMissing),
        }));
      return { ...whole, accounts, finished: finished.has(whole.id) };
    })
    .filter((whole) => whole.accounts.length > 0);
};

export const confirmBody = (
  picks: Picks,
  accepted: ReadonlySet<string>,
  { parts, finished }: Replaced = NOTHING_REPLACED,
) => {
  const taken = new Set(Object.values(picks));
  const chosen = Object.entries(parts).filter(
    ([account, whole]) => picks[account] === null && !taken.has(whole),
  );
  const closed = [...finished].filter((id) => chosen.some(([, whole]) => whole === id));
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
