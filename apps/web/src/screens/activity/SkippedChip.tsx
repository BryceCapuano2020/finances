export const SkippedChip = ({ count }: { count: number }) => (
  <span className="act-chip skipped">
    {count} skipped<span className="act-long">, changed since</span>
  </span>
);
