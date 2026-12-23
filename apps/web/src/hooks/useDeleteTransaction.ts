import { deletionNeedsReread, editMovesOlderTotals, withoutTransactions } from "@finances/core";
import { deleteJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { announceListEdits } from "../lib/listEdits.ts";
import { undoBatch } from "../lib/undoBatch.ts";

const batch = undoBatch((titles) =>
  titles.length === 1 ? `Deleted ${titles[0]}` : `${titles.length} deleted`,
);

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
          (s) => deletionNeedsReread(s, id) || editMovesOlderTotals(s, id),
        )
          .then(
            () => announceListEdits([{ id, patch: {}, removed: true }]),
            () => toast.refuse("Could not delete. Try again."),
          )
          .finally(() => setHidden(id, false)),
    });
};
