import type { ReactNode, Ref } from "react";
import { StatusChip } from "../../components/StatusChip.tsx";
import type { SourceStatus } from "../../lib/syncStatus.ts";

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
  status: SourceStatus;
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
    <StatusChip icon={status.icon} label={status.label} tone={status.tone} />
    <span className="muted small conn-age">{age}</span>
    <div className="conn-actions">{actions}</div>
    {detail}
  </div>
);
