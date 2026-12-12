import type { Detector, Insight, Severity, Snapshot } from "../domain.ts";
import { fixedLineDrift } from "./budget-fixed.ts";
import { paydayMonths } from "./budget-paydays.ts";
import { compoundingRollover } from "./budget-rollover.ts";
import { goalPace } from "./goal-pace.ts";
import { idleCash } from "./idle-cash.ts";
import { misfiledPayments } from "./misfiled-payments.ts";
import { staleStreams } from "./stale-streams.ts";

const DETECTORS: Detector[] = [
  fixedLineDrift,
  compoundingRollover,
  paydayMonths,
  idleCash,
  goalPace,
  staleStreams,
  misfiledPayments,
];

export { type Chores, chores } from "./chores.ts";

const SEVERITY_RANK: Record<Severity, number> = { act: 0, warn: 1, info: 2 };

const compare = (a: Insight, b: Insight): number =>
  SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const firstPerLabel = (insights: Insight[]): Insight[] => {
  const seen = new Set<string>();
  return insights.filter((i) => {
    const label = i.label ?? i.key;
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
};

export const runDetectors = (snapshot: Snapshot): Insight[] =>
  firstPerLabel(DETECTORS.flatMap((detect) => detect(snapshot)).sort(compare));
