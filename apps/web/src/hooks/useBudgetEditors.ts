import {
  addMonths,
  type BudgetLine,
  type BudgetSettings,
  copyForward,
  type IsoMonth,
} from "@finances/core";
import { postJson, putJson } from "../api.ts";
import { useData } from "../data.tsx";
import { setBudgetSettings, setMonthLines, setPlanned } from "../lib/edits.ts";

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

  const saveLines = (month: IsoMonth, lines: BudgetLine[]) =>
    editSnapshot(
      (s) => setMonthLines(s, month, lines),
      async () => {
        for (const l of lines) {
          await putJson(`/api/budget/${month}/${l.categoryId}`, { plannedCents: l.plannedCents });
        }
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

  return { saveSettings, savePlanned, saveLines, copyPrevious };
};
