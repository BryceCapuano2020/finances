import {
  type Account,
  DEMO_TODAY,
  demoSnapshot,
  formatBalance,
  formatCents,
  formatDollars,
  formatSigned,
  isDebt,
  type Period,
  roomFigures,
  type Snapshot,
  todayIso,
} from "@finances/core";
import { version } from "../package.json";
import { type Input, isoDate, num, object, text } from "./input.ts";
import { overview } from "./overview.ts";

const formatters = {
  dollars: formatDollars,
  cents: (cents: number) => formatCents(cents, { cents: true }),
  signed: formatSigned,
  balance: formatBalance,
};

const period = (input: Input): Period => {
  const value = object(input, "period");
  isoDate(value, "start");
  isoDate(value, "end");
  return value as unknown as Period;
};

const formatter = (style: string) => {
  if (!Object.hasOwn(formatters, style)) throw new Error(`Unknown style: ${style}`);
  return formatters[style as keyof typeof formatters];
};

export const methods: Record<string, (input: Input) => object> = {
  version: () => ({ version }),
  today: (input) => ({ today: todayIso(new Date(), text(input, "timeZone")) }),
  demo: () => ({ snapshot: demoSnapshot(), today: DEMO_TODAY }),
  rooms: (input) =>
    roomFigures(object(input, "snapshot") as unknown as Snapshot, isoDate(input, "today")),
  overview: (input) =>
    overview(
      object(input, "snapshot") as unknown as Snapshot,
      period(input),
      isoDate(input, "today"),
    ),
  accountBalance: (input) => {
    const account = object(input, "account") as unknown as Account;
    const cents = num(object(input, "account"), "balanceCents");
    return { text: (isDebt(account) ? formatCents : formatBalance)(cents) };
  },
  format: (input) => ({ text: formatter(text(input, "style"))(num(input, "cents")) }),
};
