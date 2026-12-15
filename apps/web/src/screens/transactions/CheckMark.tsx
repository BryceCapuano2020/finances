export const CheckMark = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
    {on ? (
      <path d="M4.6 8.3l2.3 2.3 4.5-4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    ) : null}
  </svg>
);
