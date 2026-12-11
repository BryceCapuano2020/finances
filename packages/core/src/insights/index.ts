import type { Detector, Insight, Severity, Snapshot } from "../domain.ts";
import { fixedLineDrift } from "./budget-fixed.ts";
import { paydayMonths } from "./budget-paydays.ts";
import { compoundingRollover } from "./budget-rollover.ts";
import { duplicateRules } from "./duplicate-rules.ts";
import { genericMerchants } from "./generic-merchants.ts";
import { goalPace } from "./goal-pace.ts";
import { idleCash } from "./idle-cash.ts";
import { misfiledPayments } from "./misfiled-payments.ts";
import { staleStreams } from "./stale-streams.ts";

export { GENERIC_MERCHANT_NAMES } from "./generic-merchants.ts";
export { REFERENCE_APY } from "./idle-cash.ts";

const DETECTORS: Detector[] = [
  fixedLineDrift,
  compoundingRollover,
  paydayMonths,
  idleCash,
  goalPace,
  duplicateRules,
  genericMerchants,
  staleStreams,
  misfiledPayments,
];

const SEVERITY_RANK: Record<Severity, number> = { act: 0, warn: 1, info: 2 };

const compare = (a: Insight, b: Insight): number =>
  SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export const runDetectors = (snapshot: Snapshot): Insight[] =>
  DETECTORS.flatMap((detect) => detect(snapshot)).sort(compare);
