import {
  DEMO_TODAY,
  demoSnapshot,
  formatCents,
  formatDollars,
  formatSigned,
  roomFigures,
  type Snapshot,
  todayIso,
} from "@finances/core";
import { version } from "../package.json";
import { type Input, isoDate, num, object, text } from "./input.ts";

const formatters = {
  dollars: formatDollars,
  cents: (cents: number) => formatCents(cents, { cents: true }),
  signed: formatSigned,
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
  format: (input) => ({ text: formatter(text(input, "style"))(num(input, "cents")) }),
};
