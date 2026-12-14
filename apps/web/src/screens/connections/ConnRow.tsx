import type { ReactNode, Ref } from "react";

export const ConnRow = ({
  name,
  fed,
  status,
  age,
  actions,
  detail,
  ref,
}: {
  ref?: Ref<HTMLDivElement>;
  name: string;
  fed: { text: string; title: string };
  status: { label: string; tone: string };
  age: string;
  actions: ReactNode;
  detail?: ReactNode;
}) => (
  <div className="conn-row" ref={ref}>
    <div className="conn-name">
      <span>{name}</span>
      {fed.text ? (
        <span className="muted small conn-fed" title={fed.title}>
          {fed.text}
        </span>
      ) : null}
    </div>
    <span className={`conn-status ${status.tone}`}>{status.label}</span>
    <span className="muted small conn-age">{age}</span>
    <div className="conn-actions">{actions}</div>
    {detail}
  </div>
);
