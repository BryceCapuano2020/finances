import type { BillsBlock as Bills, FlexibleBlock } from "@finances/core";
import { ProgressBar } from "../../components/ui.tsx";
import { formatDollars } from "../../lib/format.ts";

/** The bar, the left line and the days under the Flexible spending figure. Text comes from core. */
export const FlexibleBar = ({ block }: { block: FlexibleBlock }) =>
  block.usedFraction === null ? null : (
    <div className="strip-flex">
      <ProgressBar
        pct={block.usedFraction}
        tone={block.over ? "bad" : "accent"}
        {...(block.monthFraction === null ? {} : { tick: block.monthFraction })}
      />
      <div className="strip-sub">
        <span>{block.leftLabel}</span>
        {block.daysLabel ? <span>{block.daysLabel}</span> : null}
      </div>
    </div>
  );

export const BillsBlock = ({ block }: { block: Bills }) => (
  <div className="hero-fig strip-bills">
    <div className="label">Bills still to pay</div>
    <div className="num value">{formatDollars(block.leftCents)}</div>
    {block.nextLabel ? (
      <div className="strip-sub" data-bill-name>
        {block.nextLabel}
      </div>
    ) : null}
  </div>
);
