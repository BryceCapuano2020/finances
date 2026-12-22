import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { trapTab } from "../lib/focusTrap.ts";
import { leaveRef } from "../lib/motion.ts";
import { restoreFocus } from "../lib/restoreFocus.ts";

const ROW_KEYS = ["j", "k", "ArrowUp", "ArrowDown"];

// Keys the app listens for on window (see Shortcuts.tsx); the panel lets them through
// unless the user is typing.
const GLOBAL_KEYS = ["?", "/"];

const isTyping = (e: React.KeyboardEvent): boolean =>
  e.target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || e.target.isContentEditable);

const movesRows = (e: React.KeyboardEvent): boolean =>
  ROW_KEYS.includes(e.key) &&
  e.target instanceof HTMLElement &&
  !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) &&
  !e.target.isContentEditable &&
  !e.target.closest(".menu-popover, .picker");

export const Drawer = ({
  label,
  landmark = false,
  dialog = false,
  onClose,
  children,
}: {
  label: string;
  landmark?: boolean;
  dialog?: boolean;
  onClose: (byMouse?: boolean) => void;
  children: ReactNode;
}) => {
  const root = useRef<HTMLElement | null>(null);
  const attach = useCallback((el: HTMLElement | null) => {
    root.current = el;
    return leaveRef(el);
  }, []);
  const [modal, setModal] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    opener.current = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector(".picker:not(.leaving), .menu-popover:not(.leaving)")
      )
        close.current();
    };
    const isModal = () => {
      const scrim = document.querySelector(".drawer-scrim");
      return !!scrim && getComputedStyle(scrim).display !== "none";
    };
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !root.current || !isModal()) return;
      if (document.querySelector("[data-layer]")) return;
      if (e.target instanceof Element && e.target.closest(".picker, .menu-popover")) return;
      trapTab(e, root.current);
    };
    const measure = () => setModal(isModal());
    measure();
    // A flag for styles that need to know a drawer is open. Not a `:has()` rule on `body`: it
    // makes the browser rescan the whole page whenever any row is added.
    document.body.dataset.drawer = "";
    document.addEventListener("keydown", onKey);
    document.addEventListener("keydown", onTab, true);
    window.addEventListener("resize", measure);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keydown", onTab, true);
      window.removeEventListener("resize", measure);
      delete document.body.dataset.drawer;
    };
  }, []);
  // React puts focus back on whatever held it before a commit (the page after a scrim click).
  // Passive cleanup runs after that, so settle on the opener there. Focus that is somewhere
  // real already belongs to the user.
  useEffect(
    () => () => {
      const now = document.activeElement;
      if (!now || now === document.body || now.tagName === "MAIN") restoreFocus(opener.current);
    },
    [],
  );
  return (
    <>
      <div
        ref={leaveRef}
        className="drawer-scrim"
        aria-hidden="true"
        onClick={(e) => {
          if (e.detail < 2) close.current(true);
        }}
      />
      <aside
        ref={attach}
        className="drawer"
        data-tx-editor
        {...(dialog ? { role: "dialog" } : {})}
        {...(modal && !landmark ? { role: "dialog", "aria-modal": true } : {})}
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          } else if (
            e.target !== e.currentTarget &&
            !e.metaKey &&
            !e.ctrlKey &&
            !e.altKey &&
            !movesRows(e) &&
            !(GLOBAL_KEYS.includes(e.key) && !isTyping(e))
          )
            e.stopPropagation();
        }}
      >
        <div className="drawer-grabber" aria-hidden="true" />
        {children}
      </aside>
    </>
  );
};
