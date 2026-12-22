import { withoutTransactions } from "@finances/core";
import { deleteJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { announceListEdits } from "../lib/listEdits.ts";
import { undoBatch } from "../lib/undoBatch.ts";

// One batch for the whole app: the panel opens on several screens and they share one Undo.
const batch = undoBatch((titles) =>
  titles.length === 1 ? `Deleted ${titles[0]}` : `${titles.length} deleted`,
);

/** Takes the row off every screen now and deletes it when the Undo toast expires. */
export const useDeleteTransaction = () => {
  const toast = useToast();
  const { editSnapshot, setHidden } = useData();

  return (id: string, title: string) =>
    batch(toast, {
      label: title,
      focus: `[data-tx-id="${id}"] .tx-main`,
      hide: () => setHidden(id, true),
      restore: () => setHidden(id, false),
      commit: () =>
        editSnapshot(
          (s) => withoutTransactions(s, new Set([id])),
          () => deleteJson("/api/transactions", { ids: [id], unlink: true }),
        )
          .then(
            () => announceListEdits([{ id, patch: {}, removed: true }]),
            () => toast.show("Could not delete. Try again."),
          )
          .finally(() => setHidden(id, false)),
    });
};
