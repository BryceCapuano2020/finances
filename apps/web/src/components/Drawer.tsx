import { type ReactNode, useCallback, useLayoutEffect, useRef } from "react";
import { leaveRef } from "../lib/motion.ts";

const SCRIM_GRACE_MS = 400;

export const Drawer = ({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: (byMouse?: boolean) => void;
  children: ReactNode;
}) => {
  const root = useRef<HTMLElement | null>(null);
  const attach = useCallback((el: HTMLElement | null) => {
    root.current = el;
    return leaveRef(el);
  }, []);
  const openedAt = useRef(performance.now());
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const opener = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector(".picker:not(.leaving), .menu-popover:not(.leaving)")
      )
        close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <>
      <div
        ref={leaveRef}
        className="drawer-scrim"
        aria-hidden="true"
        onClick={() => {
          if (performance.now() - openedAt.current > SCRIM_GRACE_MS) close.current(true);
        }}
      />
      <aside
        ref={attach}
        className="drawer"
        data-tx-editor
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          } else if (e.target !== e.currentTarget && !e.metaKey && !e.ctrlKey && !e.altKey)
            e.stopPropagation();
        }}
      >
        <div className="drawer-grabber" aria-hidden="true" />
        {children}
      </aside>
    </>
  );
};
