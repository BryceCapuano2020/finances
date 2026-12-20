import { monthBarFigures } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { StripTip, type TipAnchor } from "../components/StripTip.tsx";
import { usePhone } from "../hooks/usePhone.ts";

export interface BarDatum {
  key: string;
  label: string;
  long: string;
  short: string;
  cents: number;
}

const percentOf = (share: number): string => `${share * 100}%`;

export const MonthBars = ({
  bars,
  avgCents,
  selected,
  current,
  projectedCents,
  planCents,
  isOff,
  onPick,
  onScrub,
  tip = true,
  tapReadout = false,
}: {
  bars: BarDatum[];
  avgCents: number;
  selected?: string | undefined;
  current?: string | undefined;
  projectedCents?: number | undefined;
  planCents?: number | undefined;
  isOff?: (key: string) => boolean;
  onPick?: (key: string) => void;
  onScrub?: (key: string | null) => void;
  tip?: boolean;
  tapReadout?: boolean;
}) => {
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ text: string; anchor: TipAnchor } | null>(null);
  useEffect(() => {
    const hide = () => setShown(null);
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, []);
  const figures = monthBarFigures({
    cents: bars.map((b) => b.cents),
    avgCents,
    projectedCents,
    planCents,
  });
  const show = (target: HTMLElement, bar: BarDatum) => {
    onScrub?.(bar.key);
    if (!tip) return;
    const r = target.getBoundingClientRect();
    setShown({ text: bar.label, anchor: { x: r.left + r.width / 2, y: r.top } });
  };
  const hide = () => {
    onScrub?.(null);
    setShown(null);
  };
  const touchChart = phone && tapReadout;
  const nearest = (clientX: number): BarDatum | undefined => {
    const r = box.current?.getBoundingClientRect();
    if (!r || r.width === 0) return undefined;
    const index = Math.floor(((clientX - r.left) / r.width) * bars.length);
    return bars[Math.min(bars.length - 1, Math.max(0, index))];
  };
  const touch = touchChart
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          const bar = nearest(e.clientX);
          if (bar) onScrub?.(bar.key);
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (e.buttons === 0) return;
          const bar = nearest(e.clientX);
          if (bar) onScrub?.(bar.key);
        },
        onClick: (e: React.MouseEvent) => {
          if (e.detail === 0) return; // keyboard clicks are handled by the button
          const bar = nearest(e.clientX);
          if (!bar) return;
          onScrub?.(bar.key);
          onPick?.(bar.key);
        },
      }
    : {};
  return (
    <>
      <div
        className={`year-bars${touchChart ? " touch-chart" : ""}`}
        ref={box}
        style={{ "--cols": bars.length } as React.CSSProperties}
        onPointerLeave={hide}
        {...touch}
      >
        <div
          className="year-avg"
          style={{
            bottom: `calc(var(--year-label) + var(--year-plot) * ${figures.avg})`,
          }}
          aria-hidden="true"
        />
        {planCents ? (
          <div
            className="year-plan"
            data-testid="plan-line"
            style={{
              bottom: `calc(var(--year-label) + var(--year-plot) * ${figures.plan})`,
            }}
            aria-hidden="true"
          />
        ) : null}
        {bars.map((b, index) => {
          const isSelected = selected === b.key;
          const className = `year-bar ${isSelected ? "selected" : ""} ${current === b.key ? "current" : ""} ${figures.over[index] ? "over" : ""}`;
          const inner = (
            <>
              <span className="year-plot">
                <span
                  className="year-fill"
                  style={{ height: percentOf(figures.bars[index] ?? 0) }}
                />
                {current === b.key ? (
                  <span
                    className="year-proj"
                    data-testid="current-month-outline"
                    style={{
                      height: percentOf(figures.outlines[index] ?? 0),
                    }}
                  />
                ) : null}
              </span>
              <span className="year-month" aria-hidden="true">
                <span className="year-long">{b.long}</span>
                <span className="year-short">{b.short}</span>
              </span>
            </>
          );
          if (phone && tapReadout)
            return (
              <button
                key={b.key}
                type="button"
                className={className}
                aria-label={b.label}
                aria-pressed={selected === b.key}
                onClick={(e) => {
                  if (e.detail !== 0) return; // pointer taps are handled by the chart
                  onScrub?.(b.key);
                  onPick?.(b.key);
                }}
              >
                {inner}
              </button>
            );
          if (phone)
            return (
              <div key={b.key} role="img" className={className} aria-label={b.label}>
                {inner}
              </div>
            );
          return (
            <button
              key={b.key}
              type="button"
              className={className}
              aria-label={b.label}
              aria-pressed={onPick ? isSelected : undefined}
              disabled={isOff?.(b.key) ?? false}
              onClick={() => onPick?.(b.key)}
              onPointerEnter={(e) => show(e.currentTarget, b)}
              onFocus={(e) => {
                const target = e.currentTarget;
                requestAnimationFrame(() => show(target, b));
              }}
              onBlur={hide}
            >
              {inner}
            </button>
          );
        })}
      </div>
      {shown && box.current ? (
        <StripTip
          text={shown.text}
          anchor={shown.anchor}
          bounds={box.current.getBoundingClientRect()}
        />
      ) : null}
    </>
  );
};
