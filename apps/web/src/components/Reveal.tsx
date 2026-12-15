import { type ReactNode, useEffect, useState } from "react";
import { exitMs } from "../lib/motion.ts";

export const Reveal = ({ open, children }: { open: boolean; children: ReactNode }) => {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), exitMs());
    return () => clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return (
    <div className="reveal" data-open={shown} inert={!shown}>
      <div className="reveal-inner">{children}</div>
    </div>
  );
};
