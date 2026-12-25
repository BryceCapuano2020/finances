import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushDelayedCommits } from "../lib/delayedCommit.ts";
import { exitMs } from "../lib/motion.ts";
import { restoreFocus } from "../lib/restoreFocus.ts";
import { codeFromMessage } from "../telemetry/errors.ts";
import { reportError } from "../telemetry/index.ts";

export interface ToastAction {
  label: string;
  run: () => unknown;
  focus?: string | (() => string);
  onExpire?: () => void;
}

interface ToastState {
  id: number;
  message: string;
  action?: ToastAction;
  refusal: boolean;
}

export interface ToastApi {
  show: (message: string & { readonly refusal?: never }, action?: ToastAction) => number;
  refuse: (message: string, action?: ToastAction) => number;
  dismiss: (id: number) => void;
}

const TOAST_MS = 10_000;

const Context = createContext<ToastApi>({
  show: () => 0,
  refuse: () => 0,
  dismiss: () => {},
});

export const useToast = (): ToastApi => useContext(Context);

const focusTarget = (focus: ToastAction["focus"]) => {
  requestAnimationFrame(() => {
    const selector = typeof focus === "function" ? focus() : focus;
    const target = selector ? document.querySelector<HTMLElement>(selector) : null;
    const active = document.activeElement;
    const lost = !active || active === document.body || !!active.closest(".toast-region");
    if (!target && !lost) return;
    target?.focus({ preventScroll: true });
    if (target && document.activeElement === target) return;
    restoreFocus(null);
  });
};

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.getAttribute("type") !== "checkbox" &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

let counter = 0;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [leaving, setLeaving] = useState<ToastState | null>(null);

  // Timers start and stop inside the event that asks for it, never in an effect after a render.
  const expiry = useRef<ReturnType<typeof setTimeout>>(undefined);
  const exit = useRef<ReturnType<typeof setTimeout>>(undefined);
  const live = useRef<ToastState | null>(null);
  const waiting = useRef<ToastState[]>([]);
  const closing = useRef((_id: number, _expired: boolean) => {});

  const dismiss = useCallback((id: number) => closing.current(id, true), []);

  const pause = useCallback(() => clearTimeout(expiry.current), []);
  const resume = useCallback(() => {
    pause();
    const id = live.current?.id;
    if (id !== undefined) expiry.current = setTimeout(() => dismiss(id), TOAST_MS);
  }, [pause, dismiss]);

  const present = useCallback(
    (next: ToastState) => {
      const previous = live.current;
      live.current = next;
      setToast(next);
      clearTimeout(exit.current);
      setLeaving(null);
      resume();
      previous?.action?.onExpire?.();
    },
    [resume],
  );

  const close = useCallback(
    (id: number, expired: boolean) => {
      const current = live.current;
      const closed = current?.id === id ? current : waiting.current.find((t) => t.id === id);
      if (!closed) return;
      if (closed !== current) {
        waiting.current = waiting.current.filter((t) => t !== closed);
      } else {
        live.current = null;
        clearTimeout(expiry.current);
        const next = waiting.current.shift();
        if (next) present(next);
        else {
          setToast(null);
          setLeaving(closed);
          exit.current = setTimeout(() => setLeaving(null), exitMs());
        }
      }
      if (expired) closed.action?.onExpire?.();
    },
    [present],
  );
  closing.current = close;

  useEffect(
    () => () => {
      clearTimeout(expiry.current);
      clearTimeout(exit.current);
    },
    [],
  );

  // Leaving sends what waits for this Undo, so a page restored from the back cache must not offer it.
  useEffect(() => {
    const onLeave = () => {
      flushDelayedCommits();
      for (const held of [...waiting.current, live.current]) {
        if (held?.action?.onExpire) dismiss(held.id);
      }
    };
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  }, [dismiss]);

  const raise = useCallback(
    (refusal: boolean, message: string, action?: ToastAction) => {
      counter += 1;
      const code = codeFromMessage(message);
      if (code !== "unknown") reportError(code, { surface: "toast" });
      const next = { id: counter, message, refusal, ...(action && { action }) };
      const shown = live.current;
      if (!shown?.refusal || shown.message === message) present(next);
      else {
        const refusals = waiting.current.filter((t) => t.refusal && t.message !== message);
        const success = waiting.current.find((t) => !t.refusal);
        const held = success ? [success] : [];
        waiting.current = refusal ? [...refusals, next, ...held] : [...refusals, next];
        if (!refusal) success?.action?.onExpire?.();
      }
      return next.id;
    },
    [present],
  );
  const show = useCallback<ToastApi["show"]>((m, action) => raise(false, m, action), [raise]);
  const refuse = useCallback<ToastApi["refuse"]>((m, action) => raise(true, m, action), [raise]);

  const card = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      // A toast that appears under a resting pointer gets mouseenter, so only a move holds it.
      let held = false;
      const hold = () => {
        held = true;
        pause();
      };
      const release = () => {
        if (held) resume();
        held = false;
      };
      const events = [
        ["mousemove", hold],
        ["mouseleave", release],
        ["focusin", pause],
        ["focusout", resume],
      ] as const;
      for (const [name, fn] of events) el.addEventListener(name, fn);
      return () => {
        for (const [name, fn] of events) el.removeEventListener(name, fn);
      };
    },
    [pause, resume],
  );

  const undo = (current: ToastState) => {
    const action = current.action;
    close(current.id, false);
    if (!action) return;
    Promise.resolve(action.run()).then(
      () => focusTarget(action.focus),
      () => focusTarget(action.focus),
    );
  };

  // A layout effect, so the shortcut always acts on the toast that is on screen.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const undoes = e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey;
      if (!undoes || e.altKey || !toast?.action || toast.refusal || isTyping(e.target)) return;
      e.preventDefault();
      undo(toast);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const shown = toast ?? leaving;
  const api = useMemo(() => ({ show, refuse, dismiss }), [show, refuse, dismiss]);

  return (
    <Context.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {shown ? (
          <div className={toast ? "toast" : "toast leaving"} ref={card}>
            <span>{shown.message}</span>
            {shown.action ? (
              <button
                key={shown.id}
                type="button"
                className="toast-action"
                onClick={(e) => e.detail <= 1 && undo(shown)}
              >
                {shown.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Context.Provider>
  );
};
