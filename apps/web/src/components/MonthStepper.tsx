import { addMonths } from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export const MonthStepper = ({
  month,
  onChange,
  title,
}: {
  month: string;
  onChange: (month: string) => void;
  title?: ReactNode;
}) => (
  <>
    <button
      type="button"
      className="btn ghost"
      aria-label="Previous month"
      onClick={() => onChange(addMonths(month, -1))}
    >
      <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
    {title}
    <button
      type="button"
      className="btn ghost"
      aria-label="Next month"
      onClick={() => onChange(addMonths(month, 1))}
    >
      <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  </>
);
