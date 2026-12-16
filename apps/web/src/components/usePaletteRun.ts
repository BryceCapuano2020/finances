import { useContext } from "react";
import { patchJson, postJson } from "../api.ts";
import { type Data, DataContext } from "../data.tsx";
import { patchAccount } from "../lib/accountEdits.ts";
import { delayedCommit } from "../lib/delayedCommit.ts";
import { saveCategory } from "../lib/edits.ts";
import type { Transaction } from "../lib/merchant.ts";
import { forgetMerge, recordMerge } from "../lib/mergedCategories.ts";
import type { PaletteCommand } from "../lib/paletteCommands.ts";
import { mergeCategoryInto } from "../screens/categories/merge.ts";
import { type ToastApi, useToast } from "./Toast.tsx";

const runner = ({ snapshot, demo, editSnapshot, refresh }: Data, toast: ToastApi) => {
  const recategorize = (c: Extract<PaletteCommand, { type: "recategorize" }>) => {
    const before = new Map(
      snapshot.transactions.filter((t) => c.ids.includes(t.id)).map((t) => [t.id, t]),
    );
    const apply = (change: (t: Transaction) => Transaction) =>
      editSnapshot(
        (s) => ({
          ...s,
          transactions: s.transactions.map((t) => (before.has(t.id) ? change(t) : t)),
        }),
        () => Promise.resolve(),
      );
    let changeId: string | null = null;
    const sent = demo
      ? Promise.resolve()
      : patchJson<{ changeId: string | null }>("/api/transactions", {
          ids: c.ids,
          set: { categoryId: c.categoryId },
        }).then((r) => {
          changeId = r.changeId;
        });
    apply((t) => ({ ...t, categoryId: c.categoryId, categoryFromUser: true }));
    sent.catch(() => refresh());
    toast.show(`Moved ${c.merchant} to ${c.category}`, {
      label: "Undo",
      run: async () => {
        await sent;
        if (changeId) await postJson(`/api/changes/${changeId}/undo`).catch(() => {});
        apply((t) => before.get(t.id) ?? t);
        if (changeId) await refresh();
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
    recordMerge(c.fromId, c.intoId);
    editSnapshot(
      (s) => mergeCategoryInto(s, c.fromId, c.intoId),
      () => Promise.resolve(),
    );
    const pending = delayedCommit(() => {
      if (!demo)
        postJson(`/api/categories/${c.fromId}/merge`, { intoId: c.intoId }).catch(() => refresh());
    });
    toast.show(`Merged ${c.from} into ${c.into}`, {
      label: "Undo",
      onExpire: pending.settle,
      run: () => {
        pending.cancel();
        forgetMerge(c.fromId);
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
