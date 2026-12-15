import { X } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Drawer } from "../Drawer.tsx";
import "./object.css";

export const ObjectPanel = ({
  label,
  icon,
  name,
  figureLabel,
  figure,
  scrollKey,
  onClose,
  children,
}: {
  label: string;
  icon: ReactNode;
  name: ReactNode;
  figureLabel: string;
  figure: ReactNode;
  scrollKey: string;
  onClose: (byMouse?: boolean) => void;
  children: ReactNode;
}) => {
  const top = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new subject starts at the top
  useLayoutEffect(() => {
    top.current?.closest(".drawer")?.scrollTo({ top: 0 });
  }, [scrollKey]);
  return (
    <Drawer label={label} onClose={onClose}>
      <div ref={top} className="obj obj-panel obj-form">
        <header className="obj-head">
          <span className="obj-icon">{icon}</span>
          <div className="obj-name">
            <h2>{name}</h2>
          </div>
          <span className="obj-controls">
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Close details"
              onClick={(e) => onClose(e.detail > 0)}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        </header>
        <div className="obj-figure">
          <span className="label">{figureLabel}</span>
          <span className="obj-figure-value">{figure}</span>
        </div>
        {children}
      </div>
    </Drawer>
  );
};
