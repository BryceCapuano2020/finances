import type { LucideIcon } from "lucide-react";
import type { ChipTone } from "./Chip.tsx";

export const StatusChip = ({
  icon: Icon,
  label,
  tone = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  tone?: ChipTone;
}) => (
  <span
    className={`chip status-chip ${tone === "neutral" ? "" : tone}`.trim()}
    role="img"
    aria-label={label}
    title={label}
  >
    <Icon aria-hidden="true" strokeWidth={2} />
  </span>
);
