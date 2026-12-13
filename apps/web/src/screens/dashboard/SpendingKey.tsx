import type { SpendingChart } from "../../lib/hero.ts";

export const SpendingKey = ({
  chart,
  name,
  versus,
  projected,
  hasReference,
}: {
  chart: SpendingChart;
  name: string;
  versus: string;
  projected: boolean;
  hasReference: boolean;
}) => (
  <ul className="spend-key" aria-label="Chart key">
    {chart === "difference" && hasReference ? (
      <li>
        <i className="key-line" />
        Spent minus {versus}
      </li>
    ) : (
      <>
        <li>
          <i className="key-line" />
          Spent
        </li>
        {hasReference ? (
          <li>
            <i className="key-line ref" />
            {name}
          </li>
        ) : null}
      </>
    )}
    {projected ? (
      <li>
        <i className="key-line proj" />
        Projected
      </li>
    ) : null}
    {chart === "band" ? (
      <li>
        <i className="key-band" />
        Bills
      </li>
    ) : null}
  </ul>
);
