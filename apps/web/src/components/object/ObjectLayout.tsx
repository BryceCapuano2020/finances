import { ArrowLeft, Maximize2, Trash2, X } from "lucide-react";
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
}

type Editor = (close: () => void) => ReactNode;

const BACK = {
  merchant: { href: "#/spending/transactions", label: "Transactions" },
  goal: { href: "#/plan/goals", label: "Goals" },
  category: { href: "#/spending", label: "Spending" },
};

const COUNT_MS = 350;
const FRESH_MS = 450;

const reduced = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CountUp = ({ cents, net }: { cents: number; net: boolean }) => {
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
      setShown(Math.round(cents * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents]);
  return <>{net ? formatNet(shown) : formatDollars(shown)}</>;
};

export const ProgressRing = ({ ratio, children }: { ratio: number; children: ReactNode }) => (
  <span className="obj-ring">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle className="obj-ring-track" cx="24" cy="24" r="22" />
      <circle
        className="obj-ring-fill"
        cx="24"
        cy="24"
        r="22"
        pathLength="100"
        strokeDasharray={`${Math.min(100, Math.max(0, ratio * 100))} 100`}
      />
    </svg>
    {children}
  </span>
);

const expand = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  const go = () => flushSync(() => navigate(href));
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
  onDelete,
  children,
}: {
  variant: "panel" | "page";
  target: ObjectTarget;
  label: string;
  icon: ReactNode;
  name: string;
  figure: ObjectFigure;
  scrub?: { label: string; cents: number } | null;
  nameEditor?: Editor;
  figureEditor?: Editor | undefined;
  onClose: () => void;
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
      <div className="obj-figure">
        <span className="label">{shown.label}</span>
        <InPlace prop={figure.label} editor={figureEditor} className="obj-figure-value">
          <span className={`num value ${figure.net && !scrub && figure.cents < 0 ? "pos" : ""}`}>
            {scrub ? (
              formatDollars(scrub.cents)
            ) : (
              <CountUp cents={figure.cents} net={figure.net === true} />
            )}
          </span>
          {scrub ? null : figure.chip}
        </InPlace>
      </div>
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
    <Drawer label={label} onClose={onClose}>
      {body}
    </Drawer>
  ) : (
    body
  );
};

export const ObjectSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="obj-section" aria-label={title}>
    <h3 className="label">{title}</h3>
    {children}
  </section>
);
