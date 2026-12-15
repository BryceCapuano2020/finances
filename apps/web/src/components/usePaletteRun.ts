import { useContext } from "react";
import { patchJson, postJson } from "../api.ts";
import { type Data, DataContext } from "../data.tsx";
import { patchAccount } from "../lib/accountEdits.ts";
import { saveCategory } from "../lib/edits.ts";
import type { PaletteCommand } from "../lib/paletteCommands.ts";
import { mergeCategoryInto } from "../screens/categories/merge.ts";
import { type ToastApi, useToast } from "./Toast.tsx";

const MERGE_DELAY_MS = 5200;

const runner = ({ snapshot, demo, editSnapshot, refresh }: Data, toast: ToastApi) => {
  const setCategory = (ids: string[], categoryId: string | null) =>
    editSnapshot(
      (s) => ({
        ...s,
        transactions: s.transactions.map((t) =>
          ids.includes(t.id) ? { ...t, categoryId, categoryFromUser: true } : t,
        ),
      }),
      () => patchJson("/api/transactions", { ids, set: { categoryId } }),
    ).catch(() => {});

  const recategorize = (c: Extract<PaletteCommand, { type: "recategorize" }>) => {
    const groups = new Map<string | null, string[]>();
    for (const t of snapshot.transactions)
      if (c.ids.includes(t.id))
        groups.set(t.categoryId, [...(groups.get(t.categoryId) ?? []), t.id]);
    setCategory(c.ids, c.categoryId);
    toast.show(`Moved ${c.merchant} to ${c.category}`, {
      label: "Undo",
      run: () => {
        for (const [category, ids] of groups) setCategory(ids, category);
      },
    });
  };

  const hideCategory = (c: Extract<PaletteCommand, { type: "hide-category" }>) => {
    const category = snapshot.categories.find((x) => x.id === c.id);
    if (!category) return;
    const set = (disabled: boolean) =>
      editSnapshot(
        (s) => saveCategory(s, { ...category, disabled }),
        () => patchJson(`/api/categories/${c.id}`, { disabled }),
      ).catch(() => {});
    set(true);
    toast.show(`${c.name} hidden`, { label: "Undo", run: () => set(false) });
  };

  const hideAccount = (c: Extract<PaletteCommand, { type: "hide-account" }>) => {
    const set = (hidden: boolean) =>
      editSnapshot(
        (s) => ({ ...s, accounts: patchAccount(s.accounts, c.id, { hidden }) }),
        () => patchJson(`/api/accounts/${c.id}`, { hidden }),
      ).catch(() => {});
    set(true);
    toast.show(`${c.name} hidden`, { label: "Undo", run: () => set(false) });
  };

  const mergeCategory = (c: Extract<PaletteCommand, { type: "merge-category" }>) => {
    const before = snapshot;
    editSnapshot(
      (s) => mergeCategoryInto(s, c.fromId, c.intoId),
      () => Promise.resolve(),
    );
    const timer = setTimeout(() => {
      if (!demo)
        postJson(`/api/categories/${c.fromId}/merge`, { intoId: c.intoId }).catch(() => refresh());
    }, MERGE_DELAY_MS);
    toast.show(`Merged ${c.from} into ${c.into}`, {
      label: "Undo",
      run: () => {
        clearTimeout(timer);
        editSnapshot(
          () => before,
          () => Promise.resolve(),
        );
      },
    });
  };

  return (command: PaletteCommand) => {
    if (command.type === "recategorize") recategorize(command);
    else if (command.type === "hide-category") hideCategory(command);
    else if (command.type === "hide-account") hideAccount(command);
    else mergeCategory(command);
  };
};

export const usePaletteRun = () => {
  const data = useContext(DataContext);
  const toast = useToast();
  return (command: PaletteCommand) => {
    if (data) runner(data, toast)(command);
  };
};
