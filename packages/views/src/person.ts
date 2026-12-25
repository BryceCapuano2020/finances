import {
  type Direction,
  listedRows,
  monthBarFigures,
  monthOf,
  olderStart,
  personFigures,
  personKey,
  personOf,
  personRows,
  personStartKnown,
  personSummary,
  type Transaction,
} from "@finances/core";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { monthLabel } from "./dates.ts";
import { initials } from "./initials.ts";
import { longerRows } from "./longer-rows.ts";
import { objectRows } from "./merchant.ts";
import { titles } from "./row.ts";

const SHOWN = 10;
const WORD = { in: "In", out: "Out" };

const institutionOf = (view: Prepared, tx: Transaction) =>
  view.accounts.find((a) => a.id === tx.accountId)?.institution;

const noteRows = (view: Prepared, name: string, rows: Transaction[]) => {
  const row = objectRows(view, rows);
  const title = titles(view.accounts);
  return (tx: Transaction) => {
    const said = tx.notes || title(tx).memo || tx.rawDescription;
    const repeats = said.toLowerCase().includes(name.toLowerCase());
    return { ...row(tx), title: repeats ? name : said, memo: null };
  };
};

export const personPage: View = (context, params: Params = {}) => {
  const base = prepare(context, params);
  const { today, money } = base;
  const id = text(params, "id") ?? "";
  const all = params.all === true;
  const since = olderStart(base.snapshot);
  const lacking =
    since !== undefined &&
    (all ||
      personRows(base.snapshot, id).length < SHOWN ||
      !personStartKnown(base.snapshot, id, today));
  const ranked = longerRows(base, params, lacking, since);
  const view = ranked.view;
  const { snapshot } = view;
  const rows = personRows(snapshot, id);
  const [latest] = rows;
  const name = (latest && personOf(latest, institutionOf(view, latest))) ?? id;
  const unread = since !== undefined && (!lacking || ranked.loading || ranked.failed);
  const page = {
    id,
    missing: null,
    name,
    initials: initials(name),
    longer: ranked.wanted,
    loading: ranked.loading,
    failed: ranked.failed ? "Could not load the transactions" : null,
    more: !all && (rows.length > SHOWN || unread),
    visits: (all ? rows : rows.slice(0, SHOWN)).map(noteRows(view, name, rows)),
  };
  if (rows.length === 0)
    return {
      ...page,
      more: false,
      empty: ranked.loading || ranked.failed ? null : "None",
      figure: null,
      totals: [],
      direction: null,
      directions: [],
      chart: null,
    };
  const summary = personSummary(snapshot, id, today);
  const direction = (text(params, "direction") as Direction | null) ?? summary.leading;
  const signed = (cents: number) => money.formatNet(direction === "in" ? -cents : cents);
  const cents = summary.months.map((m) => (direction === "in" ? m.inCents : m.outCents));
  const average = direction === "in" ? summary.averageInCents : summary.averageOutCents;
  const sizes = monthBarFigures({ cents, avgCents: average ?? 0 });
  const shown = (label: string, value: number) => ({
    label,
    value: money.formatNet(value),
    tone: value < 0 ? ("in" as const) : null,
  });
  const figures = personFigures(summary, money.whole);
  const totals = [
    shown("In 12 months", -figures.inCents),
    shown("Out 12 months", figures.outCents),
  ];
  const [side, other] = summary.sides;
  const both = other !== undefined;
  const single = side && !both ? totals[side === "in" ? 0 : 1] : undefined;
  return {
    ...page,
    empty: null,
    figure: single ?? shown("Net 12 months", figures.netCents),
    totals: both ? totals : [],
    direction,
    directions: both ? summary.sides.map((key) => ({ key, label: WORD[key] })) : [],
    chart: {
      title: "Last 12 months",
      rhythm: false,
      average: average === null ? null : { label: "Average", value: signed(average) },
      averageAt: average === null ? null : sizes.avg,
      planAt: null,
      bars: summary.months.map((m, i) => ({
        key: m.month,
        label: monthLabel(m.month),
        value: signed(cents[i] ?? 0),
        short: monthLabel(m.month).slice(0, 1),
        height: sizes.bars[i] ?? 0,
        outline: 0,
        over: average !== null && (sizes.over[i] ?? false),
        selected: m.month === monthOf(today),
      })),
    },
  };
};

const PEOPLE_FOUND = 3;

export const peopleNamed = (view: Prepared, query: string | undefined) => {
  const wanted = query ? personKey(query) : "";
  if (!wanted) return [];
  const found = new Map<string, string>();
  for (const tx of listedRows(view.snapshot)) {
    const name = personOf(tx, institutionOf(view, tx));
    if (name && personKey(name).includes(wanted)) found.set(personKey(name), name);
  }
  return [...found.values()]
    .slice(0, PEOPLE_FOUND)
    .map((name) => ({ name, initials: initials(name) }));
};
