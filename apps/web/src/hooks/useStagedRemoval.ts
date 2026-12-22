import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../components/Toast.tsx";
import { delayedCommit } from "../lib/delayedCommit.ts";

interface Options<T> {
  keyOf: (item: T) => string;
  single: (item: T) => string;
  commit: (items: T[]) => unknown;
}

export const useStagedRemoval = <T>({ keyOf, single, commit }: Options<T>) => {
  const toast = useToast();
  const [staged, setStaged] = useState<T[]>([]);
  const [holdSpace, setHoldSpace] = useState(false);
  const pending = useRef<T[]>([]);
  const merging = useRef(false);
  const toastId = useRef<number | undefined>(undefined);
  const onLeave = useRef<ReturnType<typeof delayedCommit>>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  const clear = useCallback(() => {
    const items = pending.current;
    pending.current = [];
    onLeave.current?.cancel();
    onLeave.current = undefined;
    setStaged([]);
    return items;
  }, []);

  const settle = useCallback(() => {
    if (merging.current || pending.current.length === 0) return;
    commitRef.current(clear());
  }, [clear]);

  const stage = (item: T) => {
    pending.current = [...pending.current, item];
    setStaged(pending.current);
    onLeave.current ??= delayedCommit(settle);
    const count = pending.current.length;
    merging.current = true;
    toastId.current = toast.show(count === 1 ? single(item) : `${count} removed`, {
      label: "Undo",
      run: clear,
      onExpire: settle,
    });
    merging.current = false;
  };

  const dismissToast = toast.dismiss;
  useEffect(
    () => () => {
      if (pending.current.length === 0) return;
      if (toastId.current !== undefined) dismissToast(toastId.current);
      settle();
    },
    [dismissToast, settle],
  );

  const keys = new Set(staged.map(keyOf));
  return {
    stage,
    isStaged: (item: T) => keys.has(keyOf(item)),
    holdSpace,
    listProps: {
      onPointerEnter: () => setHoldSpace(true),
      onPointerLeave: () => setHoldSpace(false),
    },
  };
};
