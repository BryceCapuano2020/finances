import { formatAxis } from "@finances/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useState } from "react";
import { spreadLabels } from "../lib/chartMath.ts";
import {
  fitTickCount,
  gridlines,
  makeScale,
  nearestByTime,
  project,
  timeTicks,
} from "../lib/chartScale.ts";
import { NO_DATA } from "../lib/copy.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import { formatDollars } from "../lib/format.ts";
import { endTagMargin, type SeriesPoint } from "../lib/networth.ts";
import { DateTicks, EndTags, Gridlines } from "./Axes.tsx";
import { Area, Crosshair, Line, ReferenceLine } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { useWidth } from "./useWidth.ts";

const BASE_MARGIN = { left: 48, right: 96, top: 8, bottom: 28 };
const PHONE_RIGHT = 84;
const END_TAG_HEIGHT = 34;
const PHONE_WIDTH = 520;
const LONG_SPAN_DAYS = 300;
const AXIS_CHAR_PX = 7.2;
const AXIS_PAD = 12;
const TIP_HEIGHT = 72;
const TIP_GAP = 12;

export const axisMargin = (labels: string[]): number =>
  Math.max(
    BASE_MARGIN.left,
    AXIS_PAD + Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * AXIS_CHAR_PX),
  );

export const TimeSeriesChart = ({
  series,
  reference = [],
  label,
  name = "Portfolio",
  referenceLabel = "Avg month",
  referenceDashed = true,
}: {
  series: SeriesPoint[];
  reference?: SeriesPoint[];
  label: string;
  name?: string;
  referenceLabel?: string;
  referenceDashed?: boolean;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const [wrap, W] = useWidth();
  const pinned = hover !== null;
  useEffect(() => {
    const root = wrap.current;
    if (!pinned || !root) return;
    const away = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== "mouse" && !root.contains(e.target as Node)) setHover(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pinned, wrap.current]);
  const H = W < PHONE_WIDTH ? 200 : 260;
  const endLabels = [series.at(-1), reference.at(-1)].flatMap((p) =>
    p ? [formatDollars(p.cents)] : [],
  );
  const right = endTagMargin(endLabels, W < PHONE_WIDTH ? PHONE_RIGHT : BASE_MARGIN.right);
  const sizing = makeScale([...series, ...reference], {
    width: W - BASE_MARGIN.left - right,
    height: H - BASE_MARGIN.top - BASE_MARGIN.bottom,
  });
  const MARGIN = {
    ...BASE_MARGIN,
    left: axisMargin(series.length === 0 ? [] : gridlines(sizing).map((g) => formatAxis(g.cents))),
    right,
  };
  const PLOT = { width: W - MARGIN.left - MARGIN.right, height: H - MARGIN.top - MARGIN.bottom };
  const maxTicks = W < PHONE_WIDTH ? 3 : 5;
  if (series.length === 0) return <p className="muted pad">{NO_DATA}</p>;
  const scale = makeScale(
    [...series, ...reference].sort((a, b) => a.date.localeCompare(b.date)),
    PLOT,
  );
  const referenceAt = (date: string) => reference.findLast((p) => p.date === date);
  const dateText = (date: string) =>
    scale.span > LONG_SPAN_DAYS ? monthLabel(date.slice(0, 7)) : shortDate(date);
  const xTicks = fitTickCount(maxTicks, PLOT.width, dateText(series[0]?.date ?? ""));
  const point = hover === null ? null : series[hover];
  const textFor = (p: SeriesPoint) =>
    `${name} ${shortDate(p.date)} ${p.date.slice(0, 4)} ${formatDollars(p.cents)}`;
  const step = (by: number) =>
    setHover((h) => Math.min(series.length - 1, Math.max(0, (h ?? series.length - 1) + by)));
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      Home: () => setHover(0),
      End: () => setHover(series.length - 1),
      Escape: () => setHover(null),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    move();
  };

  const endPoints = [
    ...(reference.length > 0 ? [{ name: referenceLabel, p: reference.at(-1) }] : []),
    { name, p: series.at(-1) },
  ].flatMap((e) => (e.p ? [{ name: e.name, cents: e.p.cents, y: scale.y(e.p.cents) }] : []));
  const half = END_TAG_HEIGHT / 2;
  const endYs = spreadLabels(
    endPoints.map((e) => e.y),
    END_TAG_HEIGHT,
    half,
    PLOT.height - half,
  );
  const endTags = endPoints.map((e, i) => ({
    name: e.name,
    value: formatDollars(e.cents),
    y: endYs[i] ?? e.y,
  }));
  const last = series.at(-1);
  const px = point ? scale.x(point.date) : 0;
  const py = point ? scale.y(point.cents) : 0;
  const shiftPct = PLOT.width > 0 ? Math.min(1, Math.max(0, px / PLOT.width)) * 100 : 0;
  const below = py < TIP_HEIGHT + TIP_GAP;
  const hoverAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(nearestByTime(series, scale, e.clientX - box.left - MARGIN.left));
  };

  return (
    <div className="hchart" ref={wrap}>
      <PlotFrame
        width={W}
        height={H}
        margin={MARGIN}
        label={label}
        data-margin-left={MARGIN.left}
        data-from={scale.first}
        data-plot-w={PLOT.width}
        data-plot-h={PLOT.height}
        data-to={reference.length > 0 ? reference.at(-1)?.date : series.at(-1)?.date}
        onPointerDown={hoverAt}
        onPointerMove={hoverAt}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={series.length - 1}
        aria-valuenow={hover ?? series.length - 1}
        aria-valuetext={textFor(point ?? series[series.length - 1] ?? { date: "", cents: 0 })}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <Gridlines
          width={PLOT.width}
          lines={gridlines(scale).map((g) => ({ y: g.y, label: formatAxis(g.cents) }))}
        />
        {reference.length > 0 ? (
          <ReferenceLine
            points={project(reference, scale)}
            dash={referenceDashed ? "4 4" : undefined}
            className="hchart-reference"
            stroke="var(--chart-ref)"
            strokeWidth="1.5"
          />
        ) : null}
        <Area points={project(series, scale)} bottom={PLOT.height} className="hchart-fill" />
        <Line
          points={project(series, scale)}
          className="hchart-line"
          stroke="var(--chart-line)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <DateTicks
          y={PLOT.height + 20}
          width={PLOT.width}
          ticks={timeTicks([...series, ...reference], scale, xTicks).map((t) => ({
            ...t,
            label: dateText(t.date),
          }))}
        />
        {last ? (
          <circle cx={scale.x(last.date)} cy={scale.y(last.cents)} r="4" fill="var(--chart-line)" />
        ) : null}
        <EndTags tags={endTags} x={PLOT.width + 8} />
        {point ? <Crosshair x={px} y={py} height={PLOT.height} /> : null}
      </PlotFrame>
      {point ? (
        <div
          className="hchart-tip num"
          data-date={point.date}
          style={{
            left: MARGIN.left + px,
            top: MARGIN.top + py,
            transform: below
              ? `translate(-${shiftPct}%, ${TIP_GAP}px)`
              : `translate(-${shiftPct}%, calc(-100% - ${TIP_GAP}px))`,
          }}
        >
          <span className="muted">
            {shortDate(point.date)} {point.date.slice(0, 4)}
          </span>
          <span>
            <span className="muted">{name}</span> <strong>{formatDollars(point.cents)}</strong>
          </span>
          {referenceAt(point.date) ? (
            <span className="muted">
              {referenceLabel} {formatDollars(referenceAt(point.date)?.cents ?? 0)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
