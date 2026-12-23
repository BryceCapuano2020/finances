import { type Params, prepare, text, type View } from "../context.ts";
import { sinceDate } from "../dates.ts";
import type { MoneyFormat } from "../format.ts";
import { bankEdits, editedItems } from "./bank-edits.ts";
import { demoLinkPreview } from "./demo-preview.ts";
import { isDemo, parsed } from "./input.ts";
import { itemsOf } from "./list.ts";
import {
  accountTag,
  type BriefRow,
  confirmBody,
  defaultAccepted,
  FIGURE_LABELS,
  footerText,
  initialPicks,
  type LinkPreview,
  likelyDate,
  missingPicks,
  newestFirst,
  optionsFor,
  type Picks,
  type ReviewAccount,
  rowName,
  rowTotal,
  TAG_LABELS,
} from "./review.ts";

interface Progress {
  status?: string;
  done: number;
  total: number;
  error: string | null;
}

const STOPPED: Progress = {
  status: "linking",
  done: 3,
  total: 8,
  error: "The bank took too long to answer",
};

const NOTES = [
  "Nothing is saved until Confirm.",
  "Matched rows keep the category, notes and tags already on the Ingot row.",
  "Unmatched rows stay and are flagged for review.",
];
const DISCARD = {
  first: "Discard removes the link and saves nothing.",
  held: "Discard adds nothing. Add account offers it again.",
};

const TAG_TONES = { sure: "pos", new: "accent", picked: "accent", pick: "caution" } as const;

interface Shown {
  money: MoneyFormat;
  today: string;
  picks: Picks;
  accepted: ReadonlySet<string>;
  nameOf: (id: string) => string | undefined;
}

const accountOf = (account: ReviewAccount, { money, today, picks, accepted, nameOf }: Shown) => {
  const amount = (cents: number) => ({
    text: money.formatNet(-cents),
    tone: cents > 0 ? "in" : null,
  });
  const rows = (list: BriefRow[]) =>
    newestFirst(list, (r) => r.date).map((r) => ({
      id: r.id,
      date: sinceDate(r.date, today),
      name: rowName(r),
      amount: amount(r.amountCents),
    }));
  const side = (row: BriefRow | null) =>
    row ? { name: rowName(row), amount: amount(row.amountCents) } : null;
  const pick = picks[account.plaidAccount];
  const tag = accountTag(account, pick);
  const off = account.tieOut?.ties === false ? account.tieOut.difference_cents : 0;
  return {
    id: account.plaidAccount,
    name: account.name,
    mask: account.mask,
    type: account.type,
    tag: { label: TAG_LABELS[tag], tone: TAG_TONES[tag] },
    options: optionsFor(account, nameOf).map((o) => ({
      label: o.label,
      value: o.value,
      selected: pick === o.value,
    })),
    figures: account.figures.map((f) => ({ label: FIGURE_LABELS[f.key], value: String(f.count) })),
    balance: account.tieOut
      ? off === 0
        ? { label: "Agrees", tone: "pos" }
        : { label: `Off by ${money.formatDollars(Math.abs(off))}`, tone: "caution" }
      : null,
    hasRows: rowTotal(account) > 0,
    likely: newestFirst(account.adopted.likely, likelyDate).map((p) => ({
      id: p.plaid_id,
      checked: accepted.has(p.plaid_id),
      date: sinceDate(likelyDate(p), today),
      ledger: side(p.ledger),
      bank: side(p.bank),
    })),
    onlyIngot: rows(account.unmatched.monarchRows),
    onlyBank: rows(account.unmatched.plaidRows),
  };
};

const previewOf = (params: Params, itemId: string): LinkPreview | null => {
  if (isDemo(params)) return demoLinkPreview(itemId);
  const found = parsed<LinkPreview>(params, "preview");
  return found && Array.isArray(found.accounts) ? found : null;
};

export const linkReview: View = (context, params = {}) => {
  const { money, today } = prepare(context, params);
  const itemId = text(params, "itemId") ?? "";
  const item = editedItems(itemsOf(params) ?? [], bankEdits(context.snapshot)).find(
    (i) => i.itemId === itemId,
  );
  const settled = bankEdits(context.snapshot).settled?.[itemId]?.how;
  const held = item?.status === "live" || item?.status === "paused";
  const link =
    parsed<Progress>(params, "link") ??
    (isDemo(params) && item?.status === "linking" ? STOPPED : null);
  const linking = link?.status === "linking" ? link : null;
  const preview = linking ? null : previewOf(params, itemId);
  const picks: Picks = {
    ...initialPicks(preview?.accounts ?? []),
    ...((params.picks ?? {}) as Picks),
  };
  const unchecked = new Set(Array.isArray(params.unchecked) ? params.unchecked : []);
  const accepted = new Set(
    [...defaultAccepted(preview?.accounts ?? [])].filter((id) => !unchecked.has(id)),
  );
  const missing = missingPicks(picks);
  const nameOf = (id: string) => context.snapshot.accounts.find((a) => a.id === id)?.name;
  const state = settled
    ? settled
    : linking
      ? "linking"
      : !preview
        ? params.failed === true
          ? "failed"
          : "loading"
        : preview.accounts.length === 0
          ? "empty"
          : "ready";
  return {
    name: item?.institutionName ?? "Review link",
    held,
    state,
    notes: [...NOTES, DISCARD[held ? "held" : "first"]],
    bankError: linking ? null : (link?.error ?? null),
    progress: linking
      ? { fraction: linking.total ? linking.done / linking.total : 0, error: linking.error }
      : null,
    accounts:
      state === "ready"
        ? (preview?.accounts ?? []).map((a) =>
            accountOf(a, { money, today, picks, accepted, nameOf }),
          )
        : [],
    footer: { text: footerText(missing), tone: missing > 0 ? "caution" : "pos" },
    ready: state === "ready" && missing === 0,
    body: JSON.stringify(confirmBody(picks, accepted)),
  };
};
