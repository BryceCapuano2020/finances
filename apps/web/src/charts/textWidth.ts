import type { Measure } from "../lib/sankeyView.ts";

let canvas: CanvasRenderingContext2D | null = null;

export const measureWith = (size: number, weight: number): Measure => {
  const live = typeof document !== "undefined";
  if (live) canvas ??= document.createElement("canvas").getContext("2d");
  const family = live ? getComputedStyle(document.body).fontFamily : "";
  return (text) => {
    if (!canvas) return text.length * size * 0.55;
    canvas.font = `${weight} ${size}px ${family}`;
    return canvas.measureText(text).width;
  };
};
