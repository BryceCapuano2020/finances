import { useEffect, useState } from "react";

export const FIRST = 12;
export const STEP = 40;

// How many of `total` rows to draw next: the first screen at once, then a chunk per turn.
export const nextCount = (drawn: number, total: number): number => Math.min(total, drawn + STEP);

// Draws the first rows now and the rest in chunks after paint, so a long list shows quickly
// and never holds the main thread for one long task.
export const useGradual = (total: number): number => {
  const [drawn, setDrawn] = useState(FIRST);
  useEffect(() => {
    if (drawn >= total) return;
    const id = setTimeout(() => setDrawn((n) => nextCount(n, total)), 0);
    return () => clearTimeout(id);
  }, [drawn, total]);
  return Math.min(drawn, total);
};
