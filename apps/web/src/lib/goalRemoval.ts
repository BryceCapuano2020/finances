import type { Goal } from "@finances/core";

interface Removal {
  goals: Goal[];
  order: string[];
}

let current: Removal | null = null;
let merging = false;

export const stageGoalRemoval = (goal: Goal, order: string[]): Removal => {
  current = { goals: [...(current?.goals ?? []), goal], order: current?.order ?? order };
  return current;
};

export const takeGoalRemoval = (): Removal => {
  const taken = current ?? { goals: [], order: [] };
  current = null;
  return taken;
};

export const whileMerging = <T>(work: () => T): T => {
  merging = true;
  try {
    return work();
  } finally {
    merging = false;
  }
};

export const expireGoalRemoval = (): void => {
  if (!merging) current = null;
};
