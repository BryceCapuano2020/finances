import type { ToastApi } from "../components/Toast.tsx";
import { delayedCommit } from "./delayedCommit.ts";

interface Removal {
  label: string;
  /** Takes the row off the screen now. */
  hide: () => void;
  /** Saves the removal when the Undo window closes. */
  commit: () => void;
  /** Brings the row back. */
  restore: () => void;
  /** Where focus lands after Undo. */
  focus?: string;
}

/**
 * Removes inside one toast window share one toast and one Undo. Nothing is
 * saved until the toast expires. Make one batch per screen and call it for
 * each removal.
 */
export const undoBatch = (message: (labels: string[]) => string) => {
  let open: { removal: Removal; pending: ReturnType<typeof delayedCommit> }[] = [];
  let replacing = false;

  return (toast: ToastApi, removal: Removal) => {
    removal.hide();
    open.push({ removal, pending: delayedCommit(removal.commit) });
    // Showing the next toast expires the last one. That is the same batch, so skip it.
    replacing = true;
    toast.show(message(open.map((o) => o.removal.label)), {
      label: "Undo",
      ...(removal.focus ? { focus: removal.focus } : {}),
      onExpire: () => {
        if (replacing) return;
        const closed = open;
        open = [];
        for (const o of closed) o.pending.settle();
      },
      run: () => {
        const undone = open;
        open = [];
        for (const o of undone) {
          o.pending.cancel();
          o.removal.restore();
        }
      },
    });
    replacing = false;
  };
};
