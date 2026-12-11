import type { Insight } from "@finances/core";
import { useState } from "react";
import { Figures } from "./ui.tsx";

export const InsightItem = ({
  insight,
  onDismiss,
}: {
  insight: Insight;
  onDismiss?: (key: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="insight">
      <i className={`dot ${insight.severity}`} />
      <div className="grow">
        <div className="insight-title">{insight.title}</div>
        <Figures figures={insight.figures} />
        {open ? <p className="muted detail">{insight.detail}</p> : null}
        <div className="actions">
          <button
            type="button"
            className="btn ghost"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            Details
          </button>
          {onDismiss ? (
            <button type="button" className="btn ghost" onClick={() => onDismiss(insight.key)}>
              Dismiss
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
