import { useEffect, useState } from "react";
import type { Measure } from "../lib/sankeyView.ts";

const widths = new Map<string, number>();
let canvas: CanvasRenderingContext2D | null = null;

export const measureWith = (size: number, weight: number): Measure => {
  const live = typeof document !== "undefined";
  if (live) canvas ??= document.createElement("canvas").getContext("2d");
  const family = live ? getComputedStyle(document.body).fontFamily : "";
  const font = `${weight} ${size}px ${family}`;
  return (text) => {
    const key = `${font}|${text}`;
    const known = widths.get(key);
    if (known !== undefined) return known;
    if (canvas) canvas.font = font;
    const width = canvas ? canvas.measureText(text).width : text.length * size * 0.55;
    if (live && document.fonts.status === "loaded") widths.set(key, width);
    return width;
  };
};

export const useFontsReady = (): boolean => {
  const [ready, setReady] = useState(
    () => typeof document === "undefined" || document.fonts.status === "loaded",
  );
  useEffect(() => {
    if (!ready) document.fonts.ready.then(() => setReady(true));
  }, [ready]);
  return ready;
};
