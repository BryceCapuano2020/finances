import {
  accountSavedSeries,
  changeSavedSeries,
  type Goal,
  goalContributions,
  goalPace,
  goalProgress,
  shownSavedCents,
} from "@finances/core";
import { useMemo } from "react";
import { useData } from "../data.tsx";
import { useGoalBalances } from "./GoalBalances.tsx";
import { useActivity } from "./useActivity.ts";

export const useGoalPace = (goal: Goal) => {
  const { snapshot } = useData();
  const target = useMemo(() => ({ kind: "goal" as const, id: goal.id }), [goal.id]);
  const history = useActivity(null, target);
  const { rows: balances } = useGoalBalances();
  const progress = goalProgress(
    goal,
    snapshot.accounts,
    snapshot.asOf,
    goalContributions(snapshot.transactions, goal.id),
  );
  const saved = shownSavedCents(goal, progress);
  const linked = goal.accountIds ?? [];
  const series = linked.length
    ? accountSavedSeries(balances, linked)
    : changeSavedSeries(history.batches, goal.id);
  return { history, progress, saved, pace: goalPace(goal, series, saved, snapshot.asOf) };
};
