import { errorMessage, postJson } from "../api.ts";
import type { ToastApi } from "../components/Toast.tsx";
import type { Data } from "../data.tsx";
import { mergeCategoryInto } from "../screens/categories/merge.ts";
import { delayedCommit } from "./delayedCommit.ts";
import { forgetMerge, recordMerge } from "./mergedCategories.ts";

type Named = { id: string; name: string };

/**
 * Merge a category now, send it when the Undo window closes, and report a
 * failed save. Undo reverts only the merge, not edits made after it.
 * Returns the toast id.
 */
export const mergeWithUndo = (
  { demo, hold }: Data,
  toast: ToastApi,
  from: Named,
  into: Named,
  label = `Merged ${from.name} into ${into.name}`,
): number => {
  recordMerge(from.id, into.id);
  const held = hold((s) => mergeCategoryInto(s, from.id, into.id));
  const revert = () => {
    forgetMerge(from.id);
    held.drop();
  };
  const pending = delayedCommit(() => {
    if (demo) return;
    postJson(`/api/categories/${from.id}/merge`, { intoId: into.id }).then(held.sent, (e) => {
      toast.refuse(errorMessage(e));
      revert();
    });
  });
  return toast.show(label, {
    label: "Undo",
    onExpire: pending.settle,
    run: () => {
      pending.cancel();
      revert();
    },
  });
};
