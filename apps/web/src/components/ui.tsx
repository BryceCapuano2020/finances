import type { Figure } from "@finances/core";
import { formatDollars } from "@finances/core";
import type { ReactNode } from "react";
import type { Tone } from "../lib/budget.ts";

export const Card = ({
  title,
  aside,
  children,
  flush,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) => (
  <section className="card" aria-label={title}>
    <header className="card-head">
      <h2>{title}</h2>
      {aside ? <div className="aside">{aside}</div> : null}
    </header>
    <div className={flush ? "card-body flush" : "card-body"}>{children}</div>
  </section>
);

export const Tile = ({
  label,
  value,
  sub,
  tone,
  bar,
}: {
  label: string;
  value: string;
  sub?: string | undefined;
  tone?: "pos" | "neg" | "muted";
  bar?: { pct: number; tone: Tone };
}) => (
  <div className="tile">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
    {sub ? <div className={`num sub ${tone ?? "muted"}`}>{sub}</div> : null}
    {bar ? <Bar pct={bar.pct} tone={bar.tone} /> : null}
  </div>
);

export const Bar = ({ pct, tone }: { pct: number; tone: Tone | "plain" }) => (
  <div className="bar" role="presentation">
    <div
      className={`fill ${tone}`}
      style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }}
    />
  </div>
);

export const Figures = ({ figures }: { figures: Figure[] }) => (
  <div className="figures">
    {figures.map((f) => (
      <div key={f.label}>
        <div className="label small">{f.label}</div>
        <div className="num fig">{f.cents !== undefined ? formatDollars(f.cents) : f.value}</div>
      </div>
    ))}
  </div>
);

export const Scroll = ({ children }: { children: ReactNode }) => (
  <div className="scroll" data-scroll-x>
    {children}
  </div>
);

export const Segmented = <T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) => (
  <fieldset className="segmented num">
    <legend className="sr">{label}</legend>
    {options.map((o) => (
      <button
        key={o}
        type="button"
        aria-pressed={o === value}
        className={o === value ? "on" : ""}
        onClick={() => onChange(o)}
      >
        {o}
      </button>
    ))}
  </fieldset>
);

export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="page-head">
    <h1>{title}</h1>
    {children ? <div className="aside">{children}</div> : null}
  </header>
);
