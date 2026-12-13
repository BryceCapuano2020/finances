import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

interface ToastAction {
  label: string;
  run: () => unknown;
  focus?: string | (() => string);
}

interface ToastState {
  id: number;
  message: string;
  action?: ToastAction;
}

interface ToastApi {
  show: (message: string, action?: ToastAction) => number;
  dismiss: (id: number) => void;
}

const TOAST_MS = 10_000;

const Context = createContext<ToastApi>({ show: () => 0, dismiss: () => {} });

export const useToast = (): ToastApi => useContext(Context);

const focusTarget = (focus: ToastAction["focus"]) => {
  if (!focus) return;
  requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>(
      typeof focus === "function" ? focus() : focus,
    );
    target?.focus({ preventScroll: true });
    if (target && document.activeElement === target) return;
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  });
};

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

let counter = 0;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [held, setHeld] = useState(false);

  const dismiss = useCallback(
    (id: number) => setToast((current) => (current?.id === id ? null : current)),
    [],
  );

  const show = useCallback((message: string, action?: ToastAction) => {
    counter += 1;
    const next = { id: counter, message, ...(action && { action }) };
    setToast(next);
    setHeld(false);
    return next.id;
  }, []);

  const card = useRef<HTMLDivElement>(null);
  const toastId = toast?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: rebinds when a new toast card mounts
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const hold = () => setHeld(true);
    const release = () => setHeld(false);
    const events = [
      ["mouseenter", hold],
      ["mouseleave", release],
      ["focusin", hold],
      ["focusout", release],
    ] as const;
    for (const [name, fn] of events) el.addEventListener(name, fn);
    return () => {
      for (const [name, fn] of events) el.removeEventListener(name, fn);
    };
  }, [toastId]);
  useEffect(() => {
    if (toastId === undefined || held) return;
    const timer = setTimeout(() => dismiss(toastId), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toastId, held, dismiss]);

  const undo = (current: ToastState) => {
    const action = current.action;
    dismiss(current.id);
    if (!action) return;
    Promise.resolve(action.run()).then(
      () => focusTarget(action.focus),
      () => focusTarget(action.focus),
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "z" || e.altKey || !toast?.action || isTyping(e.target)) return;
      e.preventDefault();
      undo(toast);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <Context.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast ? (
          <div className="toast" key={toast.id} ref={card}>
            <span>{toast.message}</span>
            {toast.action ? (
              <button type="button" className="toast-action" onClick={() => undo(toast)}>
                {toast.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Context.Provider>
  );
};
