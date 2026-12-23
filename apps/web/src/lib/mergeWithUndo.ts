import { errorMessage, postJson } from "../api.ts";
import type { ToastApi } from "../components/Toast.tsx";
import type { Data } from "../data.tsx";
import { mergeCategoryInto, unmergeCategory } from "../screens/categories/merge.ts";
import { delayedCommit } from "./delayedCommit.ts";
import { forgetMerge, recordMerge } from "./mergedCategories.ts";

type Named = { id: string; name: string };

/**
 * Merge a category now, send it when the Undo window closes, and report a
 * failed save. Undo reverts only the merge, not edits made after it.
 * Returns the toast id.
 */
export const mergeWithUndo = (
  { snapshot, demo, editSnapshot }: Data,
  toast: ToastApi,
  from: Named,
  into: Named,
  label = `Merged ${from.name} into ${into.name}`,
): number => {
  const before = snapshot;
  recordMerge(from.id, into.id);
  let settle: (sent: unknown) => void = () => {};
  const sent = new Promise<unknown>((resolve) => {
    settle = resolve;
  });
  const pending = delayedCommit(() => {
    if (demo) return;
    settle(postJson(`/api/categories/${from.id}/merge`, { intoId: into.id }));
  });
  editSnapshot(
    (s) => mergeCategoryInto(s, from.id, into.id),
    () => sent,
  ).catch((e) => toast.show(errorMessage(e)));
  return toast.show(label, {
    label: "Undo",
    onExpire: pending.settle,
    run: () => {
      pending.cancel();
      settle(null);
      forgetMerge(from.id);
      editSnapshot(
        (s) => unmergeCategory(s, before, from.id, into.id),
        () => Promise.resolve(),
      );
    },
  });
};
