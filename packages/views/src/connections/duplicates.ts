import {
  type DuplicateAccount,
  type DuplicatePair,
  type DuplicateSide,
  duplicatesView,
  selectedDuplicates,
} from "@finances/core";
import { type Prepared, prepare, type View } from "../context.ts";
import { sinceDate } from "../dates.ts";
import { isDemo } from "./input.ts";
import { foundDuplicates } from "./list.ts";
import { carried, sidesDiffer, sideTitle } from "./sides.ts";

const sideOf = (side: DuplicateSide, label: string | null, today: string) => ({
  label,
  title: sideTitle(side),
  date: sinceDate(side.date, today),
});

const rowOf = (pair: DuplicatePair, checked: boolean, { money, today }: Prepared) => {
  const differ = sidesDiffer(pair);
  return {
    id: pair.removeId,
    checked,
    amount: {
      text: money.formatNet(-pair.amountCents),
      tone: pair.amountCents > 0 ? "in" : null,
    },
    keep: sideOf(pair.keep, differ ? "Bank" : null, today),
    remove: differ ? sideOf(pair.remove, pair.byHand ? "Hand" : "Import", today) : null,
    byHand: pair.byHand === true,
    carries: pair.carries.map(carried),
  };
};

export const duplicates: View = (context, params = {}) => {
  const prepared = prepare(context, params);
  const found = foundDuplicates(params, context.snapshot);
  const waiting = !found && !isDemo(params) && params.failed !== true;
  const view = found && duplicatesView(found, prepared.money.whole);
  const choices = new Map(Object.entries((params.choices ?? {}) as Record<string, boolean>));
  const picked = view && selectedDuplicates(view, choices, prepared.money.whole);
  const refs = picked?.refs ?? [];
  const ticked = new Set(refs.map((r) => r.removeId));
  const empty = view !== null && view.count === 0 && view.tiedCount === 0;
  const groups = (accounts: DuplicateAccount[]) =>
    accounts.map(({ accountId, pairs }) => ({
      id: accountId,
      name: context.snapshot.accounts.find((a) => a.id === accountId)?.name ?? "Account",
      checked: pairs.every((p) => ticked.has(p.removeId)),
      rows: pairs.map((p) => rowOf(p, ticked.has(p.removeId), prepared)),
    }));
  return {
    state: empty ? "empty" : view ? "ready" : waiting ? "loading" : "failed",
    selected: String(refs.length),
    total: prepared.money.formatNet(-(picked?.totalCents ?? 0)),
    merge: `Merge ${refs.length}`,
    refs: JSON.stringify(refs),
    sure: groups(view?.sure ?? []),
    tied: groups(view?.tied ?? []),
  };
};
