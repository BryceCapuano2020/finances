import {
  type Account,
  formatAxis,
  formatBalanceAxis,
  type NetWorthBandPoint,
  type NetWorthRange,
  type WealthDay,
  type WealthRow,
  wealthLayers,
  wealthRows,
  wealthTableRows,
  wealthTimeline,
} from "@finances/core";
import { dateInputLabel, monthLabel, shortDate } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";

const LONG_SPAN_DAYS = 300;
const DATE_TICKS = 3;

export const tickIndexes = (count: number): number[] =>
  count < 2
    ? [0]
    : Array.from({ length: DATE_TICKS }, (_, i) =>
        Math.round((i * (count - 1)) / (DATE_TICKS - 1)),
      );

export const axisDate = (date: string, span: number): string =>
  span > LONG_SPAN_DAYS ? monthLabel(date.slice(0, 7)) : shortDate(date);

const rowText = (money: MoneyFormat, { key, cents }: WealthRow): string | null => {
  if (cents === null) return null;
  return key === "net" ? money.formatBalance(cents) : money.formatDollars(cents);
};

const shortText = ({ key, cents }: WealthRow): string | null => {
  if (cents === null) return null;
  return key === "net" ? formatBalanceAxis(cents) : formatAxis(cents);
};

const chartName = (range: NetWorthRange) =>
  `Net worth by cash, investments and debt over ${range === "ALL" ? "all time" : range}`;

export const wealthChart = (
  money: MoneyFormat,
  points: NetWorthBandPoint[],
  accounts: Account[],
  today: string,
  range: NetWorthRange,
) => {
  const timeline = wealthTimeline(points, accounts, today, range);
  const { days, splitFrom, bands, axis } = timeline;
  const layers = wealthLayers(days, axis);
  const last = days.at(-1);
  const columns = last ? wealthRows(last, timeline) : [];
  const values = (day: WealthDay) => wealthRows(day, timeline).map((r) => rowText(money, r));
  const from = splitFrom ?? 0;
  const table = wealthTableRows(days, range);
  const ends = [...new Set([days[0], last])].flatMap((day) =>
    day ? `${dateInputLabel(day.date)} ${money.formatBalance(day.netWorthCents)}` : [],
  );
  return {
    chart: {
      label: chartName(range),
      spoken: [chartName(range), ends.join(" to ")].join(", "),
      columns: columns.map((r, i) => ({
        key: r.key,
        name: r.name,
        value: last ? (values(last)[i] ?? null) : null,
      })),
      days: days.map((d) => ({
        date: dateInputLabel(d.date),
        values: values(d),
        short: wealthRows(d, timeline).map(shortText),
      })),
      net: layers.map((l) => l.net),
      bandsFrom: from,
      bands: bands.map((key) => ({
        key,
        from: layers.slice(from).map((l) => l[key].from),
        to: layers.slice(from).map((l) => l[key].to),
      })),
      unsplit: splitFrom === null ? days.length : splitFrom + 1,
      zero: axis.position(0),
      yTicks: axis.ticks.map(({ position, label }) => ({ position, label })),
      xTicks: tickIndexes(days.length).map((index) => ({
        index,
        label: axisDate(days[index]?.date ?? today, days.length - 1),
      })),
    },
    table: {
      columns: columns.map((r) => r.name),
      rows: table.map((day, i) => ({
        date: shortDate(day.date),
        year: day.date.slice(0, 4) !== table[i - 1]?.date.slice(0, 4) ? day.date.slice(0, 4) : null,
        values: values(day).map((v) => v ?? ""),
      })),
    },
  };
};
