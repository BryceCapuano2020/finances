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
