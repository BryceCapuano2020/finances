import type { ActionName } from "./actions.ts";
import { ACTION_TIERS, actionLimitMs } from "./tiers.ts";

export const MIN_SAMPLES = 20;

export type ActionP75 = { action: string; p75: number; samples: number };

export type SpeedFinding = {
  action: ActionName;
  p75Ms: number;
  limitMs: number;
  samples: number;
};

const isAction = (name: string): name is ActionName => Object.hasOwn(ACTION_TIERS, name);

export const speedFindings = (rows: ActionP75[]) => {
  const judged = rows
    .filter((row) => row.samples >= MIN_SAMPLES)
    .flatMap(({ action, p75, samples }): SpeedFinding[] =>
      isAction(action)
        ? [{ action, p75Ms: Math.round(p75), limitMs: actionLimitMs(action), samples }]
        : [],
    )
    .sort((a, b) => b.p75Ms - a.p75Ms);
  return {
    over: judged.filter((f) => f.p75Ms > f.limitMs),
    under: judged.filter((f) => f.p75Ms <= f.limitMs),
  };
};
