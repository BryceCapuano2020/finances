import type { ReactNode } from "react";

/** The headline and the figures beside it, shared by Overview and Cash flow. */
export const Strip = ({
  lead,
  children,
  className = "",
}: {
  lead: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <div className={`hero-top ${className}`}>
    <div className="hero-lead">{lead}</div>
    <div className="hero-stats">{children}</div>
  </div>
);

export const StripFigure = ({
  label,
  value,
  chip,
  href,
  tone,
}: {
  label: string;
  value: string;
  chip?: ReactNode;
  href?: string;
  tone?: "accent";
}) => {
  const body = (
    <>
      <div className="label">{label}</div>
      <div className={`num value ${tone ?? ""}`}>
        {value}
        {chip}
      </div>
    </>
  );
  return href ? (
    <a className="hero-fig" href={href}>
      {body}
    </a>
  ) : (
    <div className="hero-fig">{body}</div>
  );
};
