import {
  type ChangeBatch,
  DEMO_TODAY,
  demoSnapshot,
  netCents,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { views } from "@finances/views";
import { batchMoney } from "@finances/views/activity/log";
import { moneyFormat } from "@finances/views/format";
import type { ReactNode } from "react";
import { afterAll, describe, expect, it } from "vitest";
import {
  formatCents,
  formatDollars,
  formatNet,
  formatSigned,
  setShowCents,
  signed,
} from "../../lib/format.ts";
import { SplitSection } from "../../screens/transactions/SplitSection.tsx";
import { all } from "./hooks.ts";

const demo = demoSnapshot();
const base = demo.transactions[0] as Transaction;
const transfer = demo.categories.find((c) => c.kind === "transfer")?.id as string;

const amounts = [0, 1, 49, 50].flatMap((n) => (n ? [n, -n] : [n]));
const table = [false, true].flatMap((cents) => amounts.map((amount) => [amount, cents] as const));

const holding = (tx: Partial<Transaction>, cents: boolean): Snapshot => ({
  ...demo,
  preferences: { ...demo.preferences, showCents: cents } as never,
  transactions: [{ ...base, id: "signed", date: DEMO_TODAY, ...tx }],
  paybackLinks: [],
});

const activity = (entity: string, amountCents: number, cents: boolean) =>
  batchMoney(
    { id: "b", rows: [{ entity, entityId: "t", field: "x", amountCents }] } as never as ChangeBatch,
    moneyFormat(cents),
  )?.text;

const splitOnViews = (amount: number, cents: boolean) => {
  const splits = [{ categoryId: null, amountCents: amount }];
  const context = { snapshot: holding({ amountCents: amount, splits }, cents), today: DEMO_TODAY };
  const shown = views.transaction?.(context, { id: "signed" }) as {
    splits: { amount: string }[];
  };
  return shown.splits[0]?.amount;
};

const splitOnWeb = (amount: number) => {
  const tree: ReactNode = SplitSection({
    amountCents: amount,
    categoryId: null,
    lines: [{ categoryId: null, amountCents: amount }],
    categories: demo.categories,
    editing: false,
    onEdit: () => {},
    onCancel: () => {},
    onSave: () => {},
  });
  return all(tree, (n) => n.props.className === "num")[0]?.props.children;
};

const transfersOnViews = (amount: number, cents: boolean) => {
  const snapshot = holding(
    { amountCents: amount, categoryId: transfer, merchant: "Sample" },
    cents,
  );
  const shown = views.overview?.({ snapshot, today: DEMO_TODAY }, { day: DEMO_TODAY }) as {
    calendar: { days: { notSpending: { transfers: { total: string } } }[] };
  };
  return shown.calendar.days[0]?.notSpending.transfers.total;
};

afterAll(() => setShowCents(false));

describe("a signed amount reads as web writes it", () => {
  it.each(table)("for %d cents, cents shown %s", (amount, cents) => {
    setShowCents(cents);
    const money = moneyFormat(cents);
    expect({
      activity: activity("transaction", amount, cents),
      moved: activity("transfer_link", amount, cents),
      split: splitOnViews(amount, cents),
      transfers: transfersOnViews(amount, cents),
      signed: money.formatSigned(amount),
      net: money.formatNet(amount),
    }).toEqual({
      activity: formatSigned(amount),
      moved: formatCents(Math.abs(amount)),
      split: splitOnWeb(amount),
      transfers: signed(netCents([{ ...base, amountCents: amount }]), formatDollars),
      signed: formatSigned(amount),
      net: formatNet(amount),
    });
  });
});
