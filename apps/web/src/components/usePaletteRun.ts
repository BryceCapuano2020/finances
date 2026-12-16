import { isSplit, movedCopy } from "@finances/core";
import { useContext } from "react";
import { errorMessage, patchJson, postJson } from "../api.ts";
import { type Data, DataContext } from "../data.tsx";
import { patchAccount } from "../lib/accountEdits.ts";
import { delayedCommit } from "../lib/delayedCommit.ts";
import { saveCategory } from "../lib/edits.ts";
import { announceListEdits } from "../lib/listEdits.ts";
import type { Transaction } from "../lib/merchant.ts";
import { forgetMerge, recordMerge } from "../lib/mergedCategories.ts";
import type { PaletteCommand } from "../lib/paletteCommands.ts";
import { categoryUndo } from "../lib/transactionPatch.ts";
import { mergeCategoryInto } from "../screens/categories/merge.ts";
import { type ToastApi, useToast } from "./Toast.tsx";

const runner = ({ snapshot, demo, editSnapshot, refresh }: Data, toast: ToastApi) => {
  const recategorize = (c: Extract<PaletteCommand, { type: "recategorize" }>) => {
    const before = new Map(
      snapshot.transactions.filter((t) => c.ids.includes(t.id)).map((t) => [t.id, t]),
    );
    const splitIds = new Set([...before.values()].filter(isSplit).map((t) => t.id));
    const movable = (t: Transaction) => before.has(t.id) && !splitIds.has(t.id);
    const moved = c.ids.filter((id) => before.has(id) && !splitIds.has(id));
    const restore = () =>
      moved.flatMap((id) => {
        const t = before.get(id);
        return t ? [{ id, patch: categoryUndo(t) }] : [];
      });
    const patch = (change: (t: Transaction) => Transaction) =>
      editSnapshot(
        (s) => ({ ...s, transactions: s.transactions.map((t) => (movable(t) ? change(t) : t)) }),
        () => Promise.resolve(),
      );
    const done = (changeId: string | null, skipped: number) => {
      const message = skipped
        ? movedCopy(c.ids.length, skipped)
        : `Moved ${c.merchant} to ${c.category}`;
      toast.show(message, {
        label: "Undo",
        run: async () => {
          if (changeId) await postJson(`/api/changes/${changeId}/undo`).catch(() => {});
          patch((t) => before.get(t.id) ?? t);
          announceListEdits(restore());
          if (changeId) await refresh();
        },
      });
    };
    patch((t) => ({ ...t, categoryId: c.categoryId, categoryFromUser: true }));
    announceListEdits(
      moved.map((id) => ({ id, patch: { categoryId: c.categoryId, categoryFromUser: true } })),
    );
    if (demo) return done(null, splitIds.size);
    patchJson<{ changeId: string | null; skipped?: unknown[] }>("/api/transactions", {
      ids: c.ids,
      set: { categoryId: c.categoryId },
    })
      .then((r) => done(r.changeId, r.skipped?.length ?? 0))
      .catch(async (e) => {
        toast.show(errorMessage(e));
        announceListEdits(restore());
        await refresh();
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
