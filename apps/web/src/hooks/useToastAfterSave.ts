import { type ToastAction, useToast } from "../components/Toast.tsx";

/**
 * Starts a save right away, so optimistic edits stay instant, and shows the
 * success toast only once the server has said yes. A rejection goes to
 * `onFail` and is never left unhandled. A `false` result means the save
 * failed and was already reported, as `useAction` does.
 */
export const useToastAfterSave = () => {
  const toast = useToast();
  return async (
    save: () => unknown,
    message: string,
    action?: ToastAction,
    onFail?: (e: unknown) => void,
  ): Promise<boolean> => {
    try {
      if ((await save()) === false) return false;
    } catch (e) {
      onFail?.(e);
      return false;
    }
    toast.show(message, action);
    return true;
  };
};
