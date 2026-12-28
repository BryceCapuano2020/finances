import {
  type LinkPreview,
  type Picks,
  type Replaced,
  startOfReview,
  tickPart,
  waitsForBank,
} from "./review.ts";

export const NEW_CHOICE = "new";

export interface ReplaceOption {
  value: string;
  label: string;
  cents?: number | null | undefined;
}

export const replaceRows = (
  preview: LinkPreview,
  picks: Picks,
  replaced: Replaced,
  cards: { match?: string | undefined }[],
  nameOf: (id: string) => string | undefined,
) => {
  const wholes = preview.wholes ?? [];
  if (wholes.length === 0) return [];
  const taken = new Set(Object.values(picks));
  const old: ReplaceOption[] = wholes
    .filter((w) => !taken.has(w.id))
    .map((w) => ({ value: w.id, label: w.name, cents: w.cents }));
  const investments = preview.accounts.filter((a) => a.type === "investment");
  return investments.map((account) => {
    const { plaidAccount: id, match } = account;
    const offered =
      match.kind === "new"
        ? []
        : match.kind === "sure"
          ? [{ id: match.monarch, name: account.name }]
          : match.candidates;
    const others = offered
      .filter((c) => !wholes.some((w) => w.id === c.id))
      .map((c) => ({
        value: c.id,
        label: nameOf(c.id) ?? c.name,
        cents: preview.earlierCents?.[c.id],
      }));
    const pick = picks[id];
    return {
      account,
      waits: waitsForBank(preview, account),
      matched: cards.some((card) => card.match === id),
      value: replaced.parts[id] ?? (pick === undefined ? "" : (pick ?? NEW_CHOICE)),
      options: [{ value: NEW_CHOICE, label: "Nothing, new account" }, ...old, ...others],
    };
  });
};

export const chooseReplaces = (
  preview: LinkPreview,
  picks: Picks,
  replaced: Replaced,
  account: string,
  value: string,
  day: string,
): { picks: Picks; replaced: Replaced } => {
  const had = replaced.parts[account];
  let next = had ? tickPart(picks, replaced, account, had) : { picks, replaced };
  if (preview.wholes?.some((w) => w.id === value))
    next = tickPart(next.picks, next.replaced, account, value);
  else next = { ...next, picks: { ...next.picks, [account]: value === NEW_CHOICE ? null : value } };
  const { parts } = next.replaced;
  const picked = new Set(Object.values(parts));
  const chosenAll = new Set([...next.replaced.chosenAll].filter((id) => picked.has(id)));
  if (startOfReview(preview, day).replaced.parts[account] === value) chosenAll.add(value);
  return { picks: next.picks, replaced: { parts, chosenAll } };
};
