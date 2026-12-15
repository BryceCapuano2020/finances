import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Reveal } from "../../components/Reveal.tsx";

export const Unused = ({
  count,
  open,
  onToggle,
  children,
}: {
  count: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) =>
  count === 0 && !open ? null : (
    <div className="plan-unused">
      <button type="button" className="plan-unused-toggle" aria-expanded={open} onClick={onToggle}>
        <span>{count} unused</span>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <Reveal open={open}>{children}</Reveal>
    </div>
  );
