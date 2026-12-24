import { changeOf } from "@finances/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { viewOptions } from "../lib/format.ts";

export const ChangeFigure = ({
  value,
  format,
}: {
  value: number | null | undefined;
  format: (value: number) => string;
}) => {
  if (value === null || value === undefined) return "-";
  const { arrow, size } = changeOf(value, viewOptions());
  if (!arrow) return format(size);
  const Arrow = arrow === "up" ? ArrowUp : ArrowDown;
  return (
    <span className="change-figure">
      <Arrow size={14} strokeWidth={2} aria-hidden="true" />
      <span className="sr">{arrow === "up" ? "Up" : "Down"} </span>
      {format(size)}
    </span>
  );
};
