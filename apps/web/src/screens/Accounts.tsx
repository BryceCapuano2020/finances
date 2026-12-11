import type { AccountType } from "@finances/core";
import { formatCents, formatDollars } from "@finances/core";
import { useState } from "react";
import { LineChart } from "../components/LineChart.tsx";
import { Card, PageHead, Scroll, Segmented } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import {
  currentNetWorth,
  lastDays,
  netWorth,
  netWorthSeries,
  RANGES,
  type Range,
  rangeDays,
} from "../lib/networth.ts";

const TYPES: { type: AccountType; label: string }[] = [
  { type: "cash", label: "Cash" },
  { type: "investment", label: "Investments" },
  { type: "credit", label: "Credit cards" },
  { type: "loan", label: "Loans" },
  { type: "other", label: "Other" },
];

export const Accounts = () => {
  const { snapshot, today, netWorth: points } = useData();
  const [range, setRange] = useState<Range>("1Y");
  const series = lastDays(
    netWorthSeries(points, snapshot.accounts, today),
    today,
    rangeDays(range),
  );
  return (
    <>
      <PageHead title="Accounts">
        <span className="num value-lg">
          {formatDollars(currentNetWorth(points, snapshot.accounts))}
        </span>
      </PageHead>
      <Card
        title="Net worth"
        aside={<Segmented label="Range" options={RANGES} value={range} onChange={setRange} />}
      >
        <LineChart
          lines={[
            { name: "Net worth", values: series.map((p) => p.cents), color: "var(--accent)" },
          ]}
          label={`Net worth over ${range}`}
          fill
          format={formatDollars}
        />
      </Card>
      {TYPES.map(({ type, label }) => {
        const list = snapshot.accounts.filter((a) => a.type === type);
        if (list.length === 0) return null;
        return (
          <Card
            key={type}
            title={label}
            aside={<span className="num muted small">{formatDollars(netWorth(list))}</span>}
            flush
          >
            <Scroll>
              <table className="t">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Institution</th>
                    <th scope="col">Source</th>
                    <th scope="col" className="r">
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((a) => (
                    <tr key={a.id}>
                      <th scope="row">{a.name}</th>
                      <td className="muted">{a.institution}</td>
                      <td className="muted">{a.source}</td>
                      <td className={`num r ${a.balanceCents < 0 ? "neg" : ""}`}>
                        {formatCents(a.balanceCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          </Card>
        );
      })}
    </>
  );
};
