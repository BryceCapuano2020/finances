import { formatDollars, formatNet } from "../../lib/format.ts";

const Stat = ({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) => (
  <div className="side-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
    {children}
  </div>
);

export const SpendingSide = ({
  referenceLabel,
  referenceCents,
  projectedLabel,
  projectedCents,
  flexibleCents,
  bills,
}: {
  referenceLabel: string | null;
  referenceCents: number;
  projectedLabel: string;
  projectedCents: number | null;
  flexibleCents: number | null;
  bills: { paidCents: number; totalCents: number } | null;
}) => (
  <div className="spend-side-stats">
    {referenceLabel ? <Stat label={referenceLabel} value={formatNet(referenceCents)} /> : null}
    {projectedCents === null ? null : (
      <Stat label={projectedLabel} value={formatNet(projectedCents)} />
    )}
    {flexibleCents === null ? null : <Stat label="Flexible" value={formatNet(flexibleCents)} />}
    {bills ? (
      <Stat
        label="Bills paid"
        value={`${formatDollars(bills.paidCents)} of ${formatDollars(bills.totalCents)}`}
      >
        <div className="meter">
          <i
            style={{
              width: `${bills.totalCents > 0 ? Math.min(100, (bills.paidCents / bills.totalCents) * 100) : 0}%`,
            }}
          />
        </div>
      </Stat>
    ) : null}
  </div>
);
