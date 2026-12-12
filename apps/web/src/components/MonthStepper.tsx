import { addMonths } from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const MonthStepper = ({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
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
