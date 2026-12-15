import { Check, Minus, Pencil, X } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLongPress } from "../../hooks/useLongPress.ts";

export const InlineEditor = ({
  label,
  canSave,
  onSave,
  onCancel,
  children,
}: {
  label: string;
  canSave: boolean;
  onSave: () => Promise<unknown>;
  onCancel: () => void;
  children: ReactNode;
}) => {
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("input, select")?.focus();
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    try {
      await onSave();
    } catch {
      setError("Could not save. Try again.");
    }
  };
  const cancelOnEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    onCancel();
  };
  return (
    <form ref={form} className="obj-editor" onSubmit={submit} onKeyDown={cancelOnEscape}>
      <div className="obj-editor-field">{children}</div>
      <button
        type="submit"
        className="btn ghost icon-only"
        aria-label={`Save ${label}`}
        disabled={!canSave}
      >
        <Check size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="btn ghost icon-only"
        aria-label={`Cancel ${label}`}
        onClick={onCancel}
      >
        <X size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </form>
  );
};

export const InPlace = ({
  prop,
  editor,
  className = "",
  children,
}: {
  prop: string;
  editor?: ((close: () => void) => ReactNode) | undefined;
  className?: string;
  children: ReactNode;
}) => {
  const [editing, setEditing] = useState(false);
  const [armed, setArmed] = useState(false);
  const press = useLongPress(() => setArmed(true));
  const close = () => {
    setEditing(false);
    setArmed(false);
  };
  return (
    <div
      className={`obj-inplace ${className}`.trim()}
      data-prop={prop}
      data-armed={armed || undefined}
      {...(editor ? press : {})}
    >
      {editing && editor ? (
        editor(close)
      ) : (
        <>
          <span className="obj-value">{children}</span>
          {editor ? (
            <button
              type="button"
              className="btn ghost icon-only obj-edit obj-reveal"
              aria-label={`Edit ${prop.toLowerCase()}`}
              onClick={() => setEditing(true)}
            >
              <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </>
      )}
    </div>
  );
};

export const PropertyRow = ({
  label,
  mark,
  editor,
  children,
}: {
  label: string;
  mark?: ReactNode;
  editor?: (close: () => void) => ReactNode;
  children: ReactNode;
}) => (
  <div className="obj-prop">
    <span className="label obj-label">
      {mark}
      {label}
    </span>
    <InPlace prop={label} editor={editor}>
      {children}
    </InPlace>
  </div>
);

export const Empty = () => (
  <span className="obj-empty">
    <Minus size={14} strokeWidth={1.75} aria-hidden="true" />
    <span className="sr">None</span>
  </span>
);
