import { isWholeMatch, linkWorth, type SeenWorth, seenOf, type WholeFigures } from "@finances/core";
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
  awaiting?: string[];
  wholes?: {
    id: string;
    name: string;
    cents: number;
    since: string | null;
    asOf?: string | null;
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

const wholeIds = (preview: LinkPreview): Set<string> =>
  new Set((preview.wholes ?? []).map((w) => w.id));

const inCard = (a: ReviewAccount, wholes: ReadonlySet<string>): string[] => {
  if (a.type !== "investment" || a.match.kind === "new") return [];
  const offered = a.match.kind === "sure" ? [a.match.monarch] : a.match.candidates.map((c) => c.id);
  return offered.filter((id) => wholes.has(id));
};

const pickOf = (a: ReviewAccount, wholes: ReadonlySet<string>): string | null | undefined => {
  const { match } = a;
  if (match.kind === "new") return null;
  const carded = inCard(a, wholes).length;
  if (match.kind === "sure") return carded ? null : match.monarch;
  return carded === match.candidates.length ? null : undefined;
};

export const initialPicks = (
  accounts: ReviewAccount[],
  held: string[] = [],
  wholes: ReadonlySet<string> = new Set(),
): Picks =>
  Object.fromEntries(
    accounts.map((a) => [a.plaidAccount, held.includes(a.plaidAccount) ? null : pickOf(a, wholes)]),
  );

export const startOfReview = (preview: LinkPreview, day: string) => {
  const wholes = wholeIds(preview);
  const held = preview.accounts.filter((a) => waitsForBank(preview, a));
  const picks = initialPicks(
    preview.accounts,
    held.map((a) => a.plaidAccount),
    wholes,
  );
  const sure = preview.accounts.flatMap((a) => {
    const id = a.match.kind === "sure" ? inCard(a, wholes)[0] : undefined;
    const whole = preview.wholes?.find((w) => w.id === id);
    const close = whole && isWholeMatch(whole, [{ cents: a.cents ?? null }], true, day);
    return close ? [[a.plaidAccount, whole.id] as const] : [];
  });
  const replaced: Replaced = {
    parts: Object.fromEntries(sure),
    chosenAll: new Set(sure.map(([, id]) => id)),
  };
  return { picks, replaced };
};

export interface Choices {
  picks: Picks;
  replaced: Replaced;
  accepted: ReadonlySet<string>;
}

export const keptChoices = (
  before: LinkPreview,
  kept: Choices,
  preview: LinkPreview,
  day: string,
): Choices => {
  const start = startOfReview(preview, day);
  const wholes = wholeIds(preview);
  const seen = new Set(before.accounts.map((a) => a.plaidAccount));
  const stays = new Set(
    preview.accounts.flatMap((a) =>
      seen.has(a.plaidAccount) && !waitsForBank(preview, a) ? [a.plaidAccount] : [],
    ),
  );
  const merged = <T>(fresh: Record<string, T>, old: Record<string, T>): Record<string, T> =>
    Object.fromEntries([
      ...Object.entries(fresh).filter(([account]) => !stays.has(account)),
      ...Object.entries(old).filter(([account]) => stays.has(account)),
    ]);
  const offered = (ids: ReadonlySet<string> = new Set()) => [...ids].filter((id) => wholes.has(id));
  const oldRows = new Set(
    before.accounts.flatMap((a) => a.adopted.likely.map((pair) => pair.plaid_id)),
  );
  return {
    picks: merged(start.picks, kept.picks),
    replaced: {
      parts: Object.fromEntries(
        Object.entries(merged(start.replaced.parts, kept.replaced.parts)).filter(([, id]) =>
          wholes.has(id),
        ),
      ),
      chosenAll: new Set(offered(kept.replaced.chosenAll)),
      none: new Set(offered(kept.replaced.none)),
    },
    accepted: new Set([
      ...kept.accepted,
      ...[...defaultAccepted(preview.accounts)].filter((row) => !oldRows.has(row)),
    ]),
  };
};

export interface OtherBank {
  itemId: string;
  institutionName: string;
  status: string;
  awaiting?: string[] | undefined;
  accounts?: ReviewAccount[] | undefined;
}

const whyOf = (status: string, a: ReviewAccount): string => {
  if (a.cents === null) return "waiting for the bank";
  return status === "linking" ? "still linking" : "not answered";
};

export const holdNote = (preview: LinkPreview, banks: OtherBank[]) => {
  const blocking = new Set(preview.awaiting);
  const inCard = new Set(preview.accounts.map((a) => a.name));
  const found = banks.flatMap(({ itemId, institutionName, status, awaiting, accounts }) => {
    const open = (accounts ?? [])
      .filter((a) => a.type === "investment")
      .map((a) => ({ name: a.name, why: whyOf(status, a) }));
    const silent = (awaiting ?? [])
      .filter((name) => !open.some((a) => a.name === name))
      .map((name) => ({ name, why: "waiting for the bank" }));
    return [...silent, ...open]
      .filter(({ name }) => blocking.has(name))
      .filter(({ name }) => itemId !== preview.itemId || !inCard.has(name))
      .map(({ name, why }) => ({ itemId, name, rest: `, ${institutionName}, ${why}` }));
  });
  const [first, ...others] = found;
  return first
    ? { ...first, rest: others.length ? `${first.rest} and ${others.length} more` : first.rest }
    : null;
};

export const optionsFor = (
  account: ReviewAccount,
  nameOf: (id: string) => string | undefined,
  wholes: ReadonlySet<string> = new Set(),
): Option[] => {
  const fresh: Option = { label: NEW_ACCOUNT, value: null };
  const { match } = account;
  if (match.kind === "new") return [fresh];
  const picks =
    match.kind === "sure"
      ? [{ id: match.monarch, name: nameOf(match.monarch) ?? account.name }]
      : match.candidates;
  const carded = account.type === "investment" ? wholes : new Set<string>();
  const offered = picks.filter((c) => !carded.has(c.id));
  return [...offered.map((c) => ({ label: c.name, value: c.id })), fresh];
};

export const missingPicks = (picks: Picks): number =>
  Object.values(picks).filter((p) => p === undefined).length;

export interface Replaced {
  parts: Record<string, string>;
  chosenAll: ReadonlySet<string>;
  finished?: string[];
  none?: ReadonlySet<string>;
  matches?: Record<string, string>;
  seen?: SeenWorth;
}

export const NOTHING_REPLACED: Replaced = { parts: {}, chosenAll: new Set() };

const sentChoices = (
  picks: Picks,
  { parts, finished = [], matches = {} }: Pick<Replaced, "parts" | "finished" | "matches">,
) => {
  const taken = new Set(Object.values(picks));
  const chosen = Object.entries(parts).filter(
    ([account, whole]) => picks[account] === null && !taken.has(whole),
  );
  const closed = finished.filter((id) => chosen.some(([, whole]) => whole === id));
  return {
    matches: Object.fromEntries(
      Object.entries(picks).map(([account, pick]) => [account, matches[account] ?? pick ?? null]),
    ),
    ...(chosen.length > 0 && { parts: Object.fromEntries(chosen) }),
    ...(closed.length > 0 && { finished: closed }),
  };
};

export const replacementView = (
  preview: LinkPreview,
  picks: Picks,
  replaced: Replaced,
  day: string,
) => {
  const matched = new Set(Object.values(picks));
  const { parts, chosenAll } = replaced;
  const offered = (preview.wholes ?? []).filter((whole) => !matched.has(whole.id));
  const waits = Boolean(preview.awaiting?.length);
  const held = new Set(
    offered.flatMap((whole) => {
      const ticked = preview.accounts.filter((a) => parts[a.plaidAccount] === whole.id);
      const close = isWholeMatch(
        whole,
        ticked.map((a) => ({ cents: a.cents ?? null })),
        true,
        day,
      );
      return waits && !close ? [whole.id] : [];
    }),
  );
  const read = {
    netWorthCents: preview.netWorthCents ?? 0,
    earlierCents: preview.earlierCents ?? {},
    wholes: preview.wholes ?? [],
    accounts: preview.accounts,
  };
  const figures = linkWorth(
    { ...read, wholes: offered },
    { matches: picks, parts, finished: [...chosenAll].filter((id) => !held.has(id)) },
  );
  const investments = preview.accounts.filter((a) => a.type === "investment");
  const cards = offered.map((whole) => {
    const lines = investments.map((a) => ({
      id: a.plaidAccount,
      name: a.name,
      cents: a.cents ?? null,
      checked: parts[a.plaidAccount] === whole.id,
      elsewhere: (parts[a.plaidAccount] ?? whole.id) !== whole.id,
    }));
    const ticked = lines.filter((line) => line.checked);
    const all = !held.has(whole.id) && chosenAll.has(whole.id);
    return {
      ...whole,
      ...(figures.wholes[whole.id] as WholeFigures),
      all,
      held: held.has(whole.id),
      none: Boolean(replaced.none?.has(whole.id)),
      match: isWholeMatch(whole, ticked, all, day) ? ticked[0]?.id : undefined,
      lines,
    };
  });
  const matches = Object.fromEntries(cards.flatMap((c) => (c.match ? [[c.match, c.id]] : [])));
  const finished = cards.filter((c) => c.removed && !c.match).map((c) => c.id);
  const unanswered = cards.some((c) => !c.none && !c.lines.some((line) => line.checked));
  const roles = Object.fromEntries(
    cards.flatMap((c) =>
      c.lines
        .filter((line) => line.checked)
        .map((line) => [line.id, c.match ? "Matched" : `Part of ${c.name}`]),
    ),
  );
  const kept = Object.fromEntries(Object.entries(parts).filter(([id]) => !matches[id]));
  const shown = preview.netWorthCents !== undefined;
  const answered = !unanswered && missingPicks(picks) === 0;
  const sent = { parts: kept, finished, matches };
  const worth = linkWorth(read, sentChoices(picks, sent));
  return {
    cards,
    unanswered,
    roles,
    netWorth: shown
      ? {
          now: worth.netWorth.now,
          after: answered ? worth.netWorth.after : null,
          difference: answered ? worth.netWorth.difference : null,
        }
      : null,
    replaced: {
      ...replaced,
      ...sent,
      ...(shown && answered && { seen: seenOf(worth) }),
    },
  };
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
  replaced: Replaced = NOTHING_REPLACED,
) => ({
  ...sentChoices(picks, replaced),
  likelyAccepted: [...accepted],
  ...(replaced.seen && { seen: replaced.seen }),
});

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
