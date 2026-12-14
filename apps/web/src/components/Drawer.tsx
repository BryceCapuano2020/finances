import { type ReactNode, useLayoutEffect, useRef } from "react";

export const Drawer = ({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const opener = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".picker, .menu-popover")) close.current();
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
      <div className="drawer-scrim" aria-hidden="true" onClick={() => close.current()} />
      <aside
        ref={root}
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
