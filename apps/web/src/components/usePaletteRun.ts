import { editMovesOlderTotals, isSplit, movedCopy } from "@finances/core";
import { useContext } from "react";
import { errorMessage, patchJson, postJson } from "../api.ts";
import { type Data, DataContext } from "../data.tsx";
import { patchAccount } from "../lib/accountEdits.ts";
import { saveCategory } from "../lib/edits.ts";
import { announceListEdits } from "../lib/listEdits.ts";
import type { Transaction } from "../lib/merchant.ts";
import { mergeWithUndo } from "../lib/mergeWithUndo.ts";
import type { PaletteCommand } from "../lib/paletteCommands.ts";
import { categoryUndo } from "../lib/transactionPatch.ts";
import { type ToastApi, useToast } from "./Toast.tsx";

// The API takes at most this many ids per request.
const IDS_PER_REQUEST = 500;

const undoAll = (changeIds: string[]) =>
  Promise.all(changeIds.map((id) => postJson(`/api/changes/${id}/undo`)));

/** Send the move in API-sized chunks. If one fails, undo the chunks already applied. */
const moveInChunks = async (ids: string[], categoryId: string) => {
  const changeIds: string[] = [];
  let skipped = 0;
  try {
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
      const r = await patchJson<{ changeId: string | null; skipped?: unknown[] }>(
        "/api/transactions",
        { ids: ids.slice(i, i + IDS_PER_REQUEST), set: { categoryId } },
      );
      if (r.changeId) changeIds.push(r.changeId);
      skipped += r.skipped?.length ?? 0;
    }
  } catch (e) {
    await undoAll(changeIds).catch(() => {});
    throw e;
  }
  return { changeIds, skipped };
};

const runner = (data: Data, toast: ToastApi) => {
  const { snapshot, demo, editSnapshot, refresh } = data;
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
        false,
      );
    const done = (changeIds: string[], skipped: number) => {
      const message = skipped
        ? movedCopy(c.ids.length, skipped)
        : `Moved ${c.merchant} to ${c.category}`;
      toast.show(message, {
        label: "Undo",
        run: async () => {
          await undoAll(changeIds).catch(() => {});
          patch((t) => before.get(t.id) ?? t);
          announceListEdits(restore());
          if (changeIds.length) await refresh();
        },
      });
    };
    patch((t) => ({ ...t, categoryId: c.categoryId, categoryFromUser: true }));
    announceListEdits(
      moved.map((id) => ({ id, patch: { categoryId: c.categoryId, categoryFromUser: true } })),
    );
    if (demo) return done([], splitIds.size);
    moveInChunks(c.ids, c.categoryId)
      .then(async (r) => {
        done(r.changeIds, r.skipped);
        const set = { categoryId: c.categoryId };
        if (moved.some((id) => editMovesOlderTotals(snapshot, id, set))) await refresh();
      })
      .catch(async (e) => {
        toast.show(errorMessage(e));
        announceListEdits(restore());
        await refresh();
      });
  };

  // Toast success only once the server has said yes; otherwise report the error.
  const saved = (save: Promise<unknown>, message: string, undo: () => Promise<unknown>) => {
    const failed = (e: unknown) => toast.show(errorMessage(e));
    save.then(
      () => toast.show(message, { label: "Undo", run: () => undo().catch(failed) }),
      failed,
    );
  };

  const hideCategory = (c: Extract<PaletteCommand, { type: "hide-category" }>) => {
    const category = snapshot.categories.find((x) => x.id === c.id);
    if (!category) return;
    const set = (disabled: boolean) =>
      editSnapshot(
        (s) => saveCategory(s, { ...category, disabled }),
        () => patchJson(`/api/categories/${c.id}`, { disabled }),
      );
    saved(set(true), `${c.name} hidden`, () => set(false));
  };

  const hideAccount = (c: Extract<PaletteCommand, { type: "hide-account" }>) => {
    const set = (hidden: boolean) =>
      editSnapshot(
        (s) => ({ ...s, accounts: patchAccount(s.accounts, c.id, { hidden }) }),
        () => patchJson(`/api/accounts/${c.id}`, { hidden }),
      );
    saved(set(true), `${c.name} hidden`, () => set(false));
  };

  const mergeCategory = (c: Extract<PaletteCommand, { type: "merge-category" }>) => {
    mergeWithUndo(data, toast, { id: c.fromId, name: c.from }, { id: c.intoId, name: c.into });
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
