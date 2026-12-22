import {
  addMonths,
  type BudgetLine,
  type BudgetSettings,
  copyForward,
  type IsoMonth,
} from "@finances/core";
import { ApiError, deleteJson, postJson, putJson } from "../api.ts";
import { useData } from "../data.tsx";
import { removePlanned, setBudgetSettings, setMonthLines, setPlanned } from "../lib/edits.ts";

export const useBudgetEditors = () => {
  const { demo, editSnapshot } = useData();

  const saveSettings = (next: BudgetSettings) =>
    editSnapshot(
      (s) => setBudgetSettings(s, next),
      () => putJson("/api/budget-settings", next),
    );

  const savePlanned = (month: IsoMonth, categoryId: string, cents: number) =>
    editSnapshot(
      (s) => setPlanned(s, month, categoryId, cents),
      () => putJson(`/api/budget/${month}/${categoryId}`, { plannedCents: cents }),
    );

  const removeLine = (month: IsoMonth, categoryId: string) =>
    editSnapshot(
      (s) => removePlanned(s, month, categoryId),
      () =>
        deleteJson(`/api/budget/${month}/${categoryId}`).catch((e) => {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        }),
    );

  const putLines = (
    month: IsoMonth,
    lines: { categoryId: string; plannedCents: number | null }[],
  ) => (lines.length ? putJson(`/api/budget/${month}`, { lines }) : Promise.resolve());

  const saveLines = (month: IsoMonth, lines: BudgetLine[]) =>
    editSnapshot(
      (s) => setMonthLines(s, month, lines),
      () =>
        putLines(
          month,
          lines.map(({ categoryId, plannedCents }) => ({ categoryId, plannedCents })),
        ),
    );

  const restoreLines = (month: IsoMonth, previous: BudgetLine[], written: BudgetLine[]) =>
    editSnapshot(
      (s) => setMonthLines(s, month, previous),
      () => {
        const kept = new Set(previous.map((l) => l.categoryId));
        return putLines(month, [
          ...previous.map(({ categoryId, plannedCents }) => ({ categoryId, plannedCents })),
          ...written
            .filter((l) => !kept.has(l.categoryId))
            .map(({ categoryId }) => ({ categoryId, plannedCents: null })),
        ]);
      },
    );

  const copyPrevious = async (month: IsoMonth) => {
    if (demo) {
      await editSnapshot(
        (s) => setMonthLines(s, month, copyForward(s.budget, addMonths(month, -1), month)),
        async () => {},
      );
      return;
    }
    const lines = await postJson<BudgetLine[]>(`/api/budget/${month}/copy-previous`);
    await editSnapshot(
      (s) => setMonthLines(s, month, lines),
      async () => {},
    );
  };

  return { saveSettings, savePlanned, removeLine, saveLines, restoreLines, copyPrevious };
};
