import { ArrowLeft, Maximize2, X } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { type ObjectTarget, objectPath } from "../../lib/hashRoute.ts";
import { Drawer } from "../Drawer.tsx";
import { InPlace } from "./PropertyRow.tsx";
import "./object.css";

export interface ObjectFigure {
  label: string;
  value: string;
}

export const ObjectSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="obj-section" aria-label={title}>
    <h3 className="label">{title}</h3>
    {children}
  </section>
);

type Editor = (close: () => void) => ReactNode;

const BACK = {
  merchant: { href: "#/spending/transactions", label: "Transactions" },
  goal: { href: "#/plan/goals", label: "Goals" },
};

export const ObjectLayout = ({
  variant,
  target,
  label,
  icon,
  name,
  figure,
  nameEditor,
  figureEditor,
  onClose,
  children,
}: {
  variant: "panel" | "page";
  target: ObjectTarget;
  label: string;
  icon: ReactNode;
  name: string;
  figure: ObjectFigure;
  nameEditor?: Editor;
  figureEditor?: Editor | undefined;
  onClose: () => void;
  children?: ReactNode;
}) => {
  const back = BACK[target.kind];
  const top = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    top.current?.closest(".drawer")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, []);
  const Name = variant === "page" ? "h1" : "h2";
  const body = (
    <div ref={top} className={variant === "panel" ? "obj obj-panel" : "obj obj-page"}>
      {variant === "page" ? (
        <a className="obj-back" href={back.href}>
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          {back.label}
        </a>
      ) : null}
      <header className="obj-head">
        <span className="obj-icon">{icon}</span>
        <InPlace prop="Name" editor={nameEditor} className="obj-name">
          <Name tabIndex={-1}>{name}</Name>
        </InPlace>
        <span className="obj-controls">
          {variant === "panel" ? (
            <a
              className="btn ghost icon-only"
              href={`#${objectPath(target)}`}
              aria-label="Open as page"
            >
              <Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </a>
          ) : null}
          {variant === "panel" ? (
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Close"
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      </header>
      <div className="obj-figure">
        <span className="label">{figure.label}</span>
        <InPlace prop={figure.label} editor={figureEditor} className="obj-figure-value">
          <span className="num value">{figure.value}</span>
        </InPlace>
      </div>
      {children}
    </div>
  );
  return variant === "panel" ? (
    <Drawer label={label} onClose={onClose}>
      {body}
    </Drawer>
  ) : (
    body
  );
};
