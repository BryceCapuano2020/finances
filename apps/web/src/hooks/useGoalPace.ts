import {
  accountSavedSeries,
  changeSavedSeries,
  type Goal,
  goalPace,
  goalProgress,
  shownSavedCents,
} from "@finances/core";
import { useMemo } from "react";
import { useData } from "../data.tsx";
import { useAccountHistory } from "./useAccountHistory.ts";
import { useActivity } from "./useActivity.ts";

const YEAR_DAYS = 365;

export const useGoalPace = (goal: Goal) => {
  const { snapshot } = useData();
  const target = useMemo(() => ({ kind: "goal" as const, id: goal.id }), [goal.id]);
  const history = useActivity(null, target);
  const balances = useAccountHistory(YEAR_DAYS);
  const progress = goalProgress(goal, snapshot.accounts, snapshot.asOf);
  const saved = shownSavedCents(goal, progress);
  const linked = goal.accountIds ?? [];
  const series = linked.length
    ? accountSavedSeries(balances, linked)
    : changeSavedSeries(history.batches, goal.id);
  return { history, progress, saved, pace: goalPace(goal, series, saved, snapshot.asOf) };
};
