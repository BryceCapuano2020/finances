import { countUpCents } from "@finances/core";
import { ArrowLeft, Maximize2, Pencil, Trash2, X } from "lucide-react";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { type ObjectTarget, objectPath } from "../../lib/hashRoute.ts";
import { navigate } from "../../router.ts";
import { Drawer } from "../Drawer.tsx";
import { FitText } from "../FitText.tsx";
import { InPlace } from "./PropertyRow.tsx";
import "./object.css";

export interface ObjectFigure {
  label: string;
  cents: number;
  chip?: ReactNode;
  net?: boolean;
  format?: (cents: number) => string;
}

type Editor = (close: () => void) => ReactNode;

const BACK = {
  merchant: { href: "#/spending/transactions", label: "Transactions" },
  person: { href: "#/spending/transactions", label: "Transactions" },
  category: { href: "#/spending", label: "Spending" },
  bill: { href: "#/budget", label: "Budget" },
  account: { href: "#/wealth", label: "Wealth" },
  rule: { href: "#/settings/rules", label: "Rules" },
};

const COUNT_MS = 350;
const FRESH_MS = 450;

const reduced = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CountUp = ({ cents, format }: { cents: number; format: (cents: number) => string }) => {
  const [shown, setShown] = useState(() => (reduced() ? cents : 0));
  const settled = useRef(false);
  useEffect(() => {
    if (reduced() || settled.current) {
      setShown(cents);
      return;
    }
    settled.current = true;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setShown(countUpCents(cents, t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents]);
  return <>{format(shown)}</>;
};

const expand = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  const head = e.currentTarget.closest<HTMLElement>(".obj-head");
  const go = () => {
    // The old snapshot is already taken. Drop the name so the lingering drawer
    // head and the new page head never share it.
    if (head) head.style.viewTransitionName = "none";
    flushSync(() => navigate(href));
  };
  if (!document.startViewTransition || reduced()) go();
  else document.startViewTransition(go);
};

export const ObjectLayout = ({
  variant,
  target,
  label,
  icon,
  name,
  figure,
  scrub,
  nameEditor,
  figureEditor,
  onClose,
  onEdit,
  onDelete,
  children,
}: {
  variant: "panel" | "page";
  target: ObjectTarget;
  label: string;
  icon: ReactNode;
  name: string;
  figure?: ObjectFigure | undefined;
  scrub?: { label: string; cents: number } | null;
  nameEditor?: Editor;
  figureEditor?: Editor | undefined;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  children?: ReactNode;
}) => {
  const Name = variant === "page" ? "h1" : "h2";
  const back = BACK[target.kind];
  const top = useRef<HTMLDivElement>(null);
  const [fresh, setFresh] = useState(true);
  useLayoutEffect(() => {
    top.current?.closest(".drawer")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => setFresh(false), FRESH_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const href = `#${objectPath(target)}`;
  const shown = scrub ?? figure;
  const format = figure?.format ?? (figure?.net ? formatNet : formatDollars);
  const body = (
    <div
      ref={top}
      className={`${variant === "panel" ? "obj obj-panel" : "obj obj-page"}${fresh ? " obj-fresh" : ""}`}
    >
      {variant === "page" ? (
        <a className="obj-back" href={back.href}>
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          {back.label}
        </a>
      ) : null}
      <header className="obj-head">
        <span className="obj-icon">{icon}</span>
        <InPlace prop="Name" editor={nameEditor} className="obj-name">
          <FitText as={Name} text={name} tabIndex={-1} />
        </InPlace>
        <span className="obj-controls">
          {onEdit ? (
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Edit"
              data-obj-edit
              onClick={onEdit}
            >
              <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
          {variant === "panel" ? (
            <>
              <a
                className="btn ghost icon-only"
                href={href}
                aria-label="Open as page"
                onClick={(e) => expand(e, href)}
              >
                <Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />
              </a>
              <button
                type="button"
                className="btn ghost icon-only"
                aria-label="Close"
                onClick={onClose}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          ) : null}
        </span>
      </header>
      {figure && shown ? (
        <div className="obj-figure">
          <span className="label">{shown.label}</span>
          <InPlace prop={figure.label} editor={figureEditor} className="obj-figure-value">
            <span className={`num value ${figure.net && shown.cents < 0 ? "pos" : ""}`}>
              {scrub ? format(scrub.cents) : <CountUp cents={figure.cents} format={format} />}
            </span>
            {scrub ? null : figure.chip}
          </InPlace>
        </div>
      ) : null}
      {children}
      {onDelete ? (
        <button type="button" className="btn ghost obj-delete" onClick={onDelete}>
          <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
          Delete
        </button>
      ) : null}
    </div>
  );
  return variant === "panel" ? (
    <Drawer label={label} landmark onClose={onClose}>
      {body}
    </Drawer>
  ) : (
    body
  );
};

export const ObjectSection = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <section className="obj-section" aria-label={title}>
    {aside ? (
      <div className="obj-section-head">
        <h2 className="label">{title}</h2>
        {aside}
      </div>
    ) : (
      <h2 className="label">{title}</h2>
    )}
    {children}
  </section>
);
