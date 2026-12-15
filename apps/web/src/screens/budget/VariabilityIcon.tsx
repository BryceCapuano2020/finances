import type { Variability } from "@finances/core";
import { CalendarClock, Pin, Waves } from "lucide-react";

const TYPES = {
  fixed: { Icon: Pin, label: "Fixed" },
  flexible: { Icon: Waves, label: "Flexible" },
  non_monthly: { Icon: CalendarClock, label: "Non-monthly" },
};

export const VariabilityIcon = ({ type }: { type: Variability }) => {
  const { Icon, label } = TYPES[type];
  return (
    <span className="plan-type" title={label} role="img" aria-label={label}>
      <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
    </span>
  );
};
