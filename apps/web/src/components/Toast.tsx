import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRoute } from "../router.ts";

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

const Context = createContext<ToastApi>({ show: () => {} });

export const useToast = (): ToastApi => useContext(Context);

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

let counter = 0;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const route = useRoute();
  const [toast, setToast] = useState<ToastState | null>(null);
  const [seen, setSeen] = useState(route);
  if (seen !== route) {
    setSeen(route);
    setToast(null);
  }

  const dismiss = useCallback(
    (id: number) => setToast((current) => (current?.id === id ? null : current)),
    [],
  );

  const show = useCallback(
    (message: string, action?: ToastAction) => {
      counter += 1;
      const next = { id: counter, message, ...(action && { action }) };
      setToast(next);
      setTimeout(() => dismiss(next.id), TOAST_MS);
    },
    [dismiss],
  );

  const undo = (current: ToastState) => {
    current.action?.run();
    dismiss(current.id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "z" && toast?.action && !isTyping(e.target) && !e.metaKey && !e.ctrlKey)
        undo(toast);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const api = useMemo(() => ({ show }), [show]);

  return (
    <Context.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast ? (
          <div className="toast" key={toast.id}>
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
