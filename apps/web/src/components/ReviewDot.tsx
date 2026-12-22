/** The Review badge in the sidebar and tab bar: how many items wait, from core's reviewBadge. */
export const ReviewDot = ({ label }: { label: string }) => (
  <span
    className="room-dot"
    role="img"
    aria-label={`${label} items waiting`}
    title={`${label} items waiting`}
  >
    {label}
  </span>
);
