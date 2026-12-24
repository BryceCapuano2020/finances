import {
  type WealthAxis,
  type WealthBand,
  type WealthDay,
  type WealthLayer,
  type WealthLayers,
  type WealthRow,
  wealthRows,
} from "@finances/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useState } from "react";
import { spreadLabels } from "../lib/chartMath.ts";
import { fitTickCount } from "../lib/chartScale.ts";
import { NO_DATA } from "../lib/copy.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import { formatWealthRow } from "../lib/format.ts";
import { endTagMargin } from "../lib/networth.ts";
import { DateTicks, EndTags, Gridlines } from "./Axes.tsx";
import { Crosshair, Line } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { type Pt, pointsPath } from "./path.ts";
import { axisMargin } from "./TimeSeriesChart.tsx";
import { useWidth } from "./useWidth.ts";

export const SERIES_COLOR: Record<WealthRow["key"], string> = {
  cash: "var(--chart-1)",
  investments: "var(--chart-2)",
  other: "var(--chart-3)",
  debt: "var(--chart-4)",
  net: "var(--chart-line)",
};

const BASE_MARGIN = { left: 48, right: 96, top: 8, bottom: 28 };
const PHONE_RIGHT = 84;
const PHONE_WIDTH = 520;
const PHONE_PLOT = 200;
const WIDE_PLOT = 260;
const END_TAG_HEIGHT = 34;
const LONG_SPAN_DAYS = 300;
const FILL_OPACITY = 0.22;
const TIP_GAP = 12;
const TIP_HEIGHT = 128;

const ribbon = (topPath: string, bottom: Pt[]): string =>
  `${topPath} ${pointsPath(bottom.toReversed()).replace("M", "L")}Z`;

const formatEnd = (row: WealthRow | undefined): string => (row ? formatWealthRow(row) : "");
const middle = (layer: WealthLayer): number => (layer.from + layer.to) / 2;

export const StackedAreaChart = ({
  days,
  layers,
  axis,
  drawn,
  label,
}: {
  days: WealthDay[];
  layers: WealthLayers[];
  axis: WealthAxis;
  drawn: { bands: WealthBand[]; splitFrom: number | null };
  label: string;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const [wrap, W, measured] = useWidth();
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
  if (!measured) return <div className="hchart wealth-chart" ref={wrap} />;
  const phone = W < PHONE_WIDTH;
  const plotHeight = phone ? PHONE_PLOT : WIDE_PLOT;
  const last = days.at(-1);
  const endValues = last ? wealthRows(last, drawn).map(formatWealthRow) : [];
  const right = endTagMargin(endValues, phone ? PHONE_RIGHT : BASE_MARGIN.right);
  const MARGIN = {
    ...BASE_MARGIN,
    left: axisMargin(axis.ticks.map((t) => t.label)),
    right,
  };
  const PLOT = { width: W - MARGIN.left - MARGIN.right, height: plotHeight };
  const H = PLOT.height + MARGIN.top + MARGIN.bottom;
  const count = days.length;
  const y = (position: number) => PLOT.height - position * PLOT.height;
  const x = (i: number) => (count <= 1 ? PLOT.width / 2 : (i / (count - 1)) * PLOT.width);
  const edge = (pick: (l: WealthLayers) => number): Pt[] =>
    layers.map((l, i) => ({ x: x(i), y: y(pick(l)) }));
  const lastLayers = layers.at(-1);
  if (!last || !lastLayers) return <p className="muted pad">{NO_DATA}</p>;

  const { bands, splitFrom } = drawn;
  // Before per-account history only net worth is known: gray area, no bands.
  const grayEnd = splitFrom === null ? count : splitFrom + 1;
  const point = hover === null ? null : days[hover];
  const rows = (day: WealthDay) =>
    wealthRows(day, drawn).filter((r): r is WealthRow & { cents: number } => r.cents !== null);
  const text = (day: WealthDay) =>
    `${shortDate(day.date)} ${day.date.slice(0, 4)}, ${rows(day)
      .toSorted((a, b) => Number(b.key === "net") - Number(a.key === "net"))
      .map((r) => `${r.name} ${formatWealthRow(r)}`)
      .join(", ")}`;
  const step = (by: number) =>
    setHover((h) => Math.min(count - 1, Math.max(0, (h ?? count - 1) + by)));
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      Home: () => setHover(0),
      End: () => setHover(count - 1),
      Escape: () => setHover(null),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    move();
  };
  const hoverAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = PLOT.width > 0 ? (e.clientX - box.left - MARGIN.left) / PLOT.width : 0;
    setHover(Math.min(count - 1, Math.max(0, Math.round(share * (count - 1)))));
  };

  const ends = [
    ...bands.map((k) => ({ key: k, at: middle(lastLayers[k]) })),
    { key: "net" as const, at: lastLayers.net },
  ];
  const names = new Map(rows(last).map((r) => [r.key, r]));
  const endYs = spreadLabels(
    ends.map((e) => y(e.at)),
    END_TAG_HEIGHT,
    END_TAG_HEIGHT / 2,
    PLOT.height - END_TAG_HEIGHT / 2,
  );
  const endTags = ends.map((e, i) => ({
    name: names.get(e.key)?.name ?? "",
    value: formatEnd(names.get(e.key)),
    y: endYs[i] ?? y(e.at),
  }));

  const net = edge((l) => l.net);
  const px = hover === null ? 0 : x(hover);
  const py = net[hover ?? 0]?.y ?? 0;
  const shiftPct = PLOT.width > 0 ? Math.min(1, Math.max(0, px / PLOT.width)) * 100 : 0;
  const below = py < TIP_HEIGHT + TIP_GAP;
  const span = count - 1;
  const dateText = (date: string) =>
    span > LONG_SPAN_DAYS ? monthLabel(date.slice(0, 7)) : shortDate(date);
  const xTicks = fitTickCount(phone ? 3 : 5, PLOT.width, dateText(days[0]?.date ?? ""));
  const dateTicks =
    count === 1 || xTicks < 2
      ? [0]
      : Array.from({ length: xTicks }, (_, i) => Math.round((i * span) / (xTicks - 1)));
  const tipRows = rows(point ?? last).toSorted(
    (a, b) => Number(b.key === "net") - Number(a.key === "net"),
  );

  return (
    <div className="hchart wealth-chart" ref={wrap}>
      <PlotFrame
        width={W}
        height={H}
        margin={MARGIN}
        label={label}
        data-margin-left={MARGIN.left}
        data-plot-w={PLOT.width}
        data-plot-h={PLOT.height}
        data-from={days[0]?.date}
        data-to={last.date}
        onPointerDown={hoverAt}
        onPointerMove={hoverAt}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={span}
        aria-valuenow={hover ?? span}
        aria-valuetext={text(point ?? last)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <Gridlines
          width={PLOT.width}
          lines={axis.ticks.toReversed().map((t) => ({ y: y(t.position), label: t.label }))}
        />
        <line
          className="hchart-zero"
          x1="0"
          x2={PLOT.width}
          y1={y(axis.position(0))}
          y2={y(axis.position(0))}
        />
        {grayEnd > 1 ? (
          <path
            className="wealth-unsplit"
            d={ribbon(
              pointsPath(edge((l) => l.net).slice(0, grayEnd)),
              edge(() => axis.position(0)).slice(0, grayEnd),
            )}
            fill="var(--chart-ref)"
            fillOpacity={FILL_OPACITY}
          />
        ) : null}
        {bands.map((k) => {
          const from = splitFrom ?? 0;
          const top = edge((l) => l[k].to).slice(from);
          const bottom = edge((l) => l[k].from).slice(from);
          const topPath = pointsPath(top);
          return (
            <g key={k} className={`wealth-band wealth-band-${k}`} data-band={k}>
              {top.length > 1 ? (
                <path
                  d={ribbon(topPath, bottom)}
                  fill={SERIES_COLOR[k]}
                  fillOpacity={FILL_OPACITY}
                  stroke="var(--surface)"
                  strokeWidth="2"
                />
              ) : null}
              {top.length > 1 ? (
                <path
                  d={topPath}
                  fill="none"
                  stroke={SERIES_COLOR[k]}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              ) : (
                <circle cx={top[0]?.x} cy={top[0]?.y} r="3" fill={SERIES_COLOR[k]} />
              )}
            </g>
          );
        })}
        <Line
          points={net}
          className="hchart-line wealth-net"
          stroke="var(--chart-line)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <DateTicks
          y={PLOT.height + 20}
          width={PLOT.width}
          ticks={dateTicks.map((i) => ({
            x: x(i),
            date: days[i]?.date ?? "",
            label: dateText(days[i]?.date ?? ""),
          }))}
        />
        <circle cx={x(count - 1)} cy={net.at(-1)?.y ?? 0} r="4" fill="var(--chart-line)" />
        <EndTags tags={endTags} x={PLOT.width + 8} />
        {point ? <Crosshair x={px} y={py} height={PLOT.height} /> : null}
      </PlotFrame>
      {point ? (
        <div
          className="hchart-tip wealth-tip num"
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
          {tipRows.map((r) => (
            <span key={r.key} className="wealth-tip-row" data-row={r.key}>
              <span
                className="swatch"
                aria-hidden="true"
                style={{ background: SERIES_COLOR[r.key] }}
              />
              <span className="muted">{r.name}</span> <strong>{formatWealthRow(r)}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};
