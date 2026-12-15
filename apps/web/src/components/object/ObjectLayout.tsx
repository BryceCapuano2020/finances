import { ArrowLeft, Maximize2, X } from "lucide-react";
import type { ReactNode } from "react";
import { type ObjectTarget, objectPath } from "../../lib/hashRoute.ts";
import { Drawer } from "../Drawer.tsx";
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
  onClose,
  children,
}: {
  variant: "panel" | "page";
  target: ObjectTarget;
  label: string;
  icon: ReactNode;
  name: string;
  figure: ObjectFigure;
  onClose: () => void;
  children?: ReactNode;
}) => {
  const back = BACK[target.kind];
  const Name = variant === "page" ? "h1" : "h2";
  const body = (
    <div className={variant === "panel" ? "obj obj-panel" : "obj obj-page"}>
      {variant === "page" ? (
        <a className="obj-back" href={back.href}>
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          {back.label}
        </a>
      ) : null}
      <header className="obj-head">
        <span className="obj-icon">{icon}</span>
        <Name className="obj-name" tabIndex={-1}>
          {name}
        </Name>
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
        <span className="num value">{figure.value}</span>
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
