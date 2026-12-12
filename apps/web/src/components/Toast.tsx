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
  run: () => void;
}

interface ToastState {
  id: number;
  message: string;
  action?: ToastAction;
}

interface ToastApi {
  show: (message: string, action?: ToastAction) => void;
}

const TOAST_MS = 5000;
const STACK_LIMIT = 10;

const Context = createContext<ToastApi>({ show: () => {} });

export const useToast = (): ToastApi => useContext(Context);

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback(
    (id: number) => setToasts((list) => list.filter((t) => t.id !== id)),
    [],
  );

  const show = useCallback(
    (message: string, action?: ToastAction) => {
      counter.current += 1;
      const toast = { id: counter.current, message, ...(action && { action }) };
      setToasts((list) => [...list, toast].slice(-STACK_LIMIT));
      setTimeout(() => dismiss(toast.id), TOAST_MS);
    },
    [dismiss],
  );

  const latest = toasts.findLast((t) => t.action);
  const undo = (toast: ToastState) => {
    toast.action?.run();
    dismiss(toast.id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "z" && latest && !isTyping(e.target) && !e.metaKey && !e.ctrlKey) undo(latest);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const api = useMemo(() => ({ show }), [show]);

  return (
    <Context.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <span>{t.message}</span>
            {t.action ? (
              <button type="button" className="toast-action" onClick={() => undo(t)}>
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </Context.Provider>
  );
};
