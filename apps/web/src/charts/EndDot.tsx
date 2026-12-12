export const EndDot = ({ x, y }: { x: number; y: number }) => (
  <span className="spend-halo" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
    <span className="spend-dot" />
  </span>
);
