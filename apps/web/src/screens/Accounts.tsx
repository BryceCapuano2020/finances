import type { AccountType } from "@finances/core";
import { formatCents, formatDollars } from "@finances/core";
import { NetWorthChart } from "../components/NetWorthChart.tsx";
import { Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { sourceLabel } from "../lib/labels.ts";
import { currentNetWorth, netWorth } from "../lib/networth.ts";
import { InvestmentSection } from "./investments/InvestmentSection.tsx";

const HISTORY_PREFIX = "monarch:history-";

const TYPES: { type: AccountType; label: string }[] = [
  { type: "cash", label: "Cash" },
  { type: "investment", label: "Investments" },
  { type: "credit", label: "Credit cards" },
  { type: "loan", label: "Loans" },
  { type: "other", label: "Other" },
];

export const Accounts = () => {
  const { snapshot, today, netWorth: points } = useData();
  return (
    <>
      <PageHead title="Accounts">
        <span className="num value-lg">
          {formatDollars(currentNetWorth(points, snapshot.accounts, today))}
        </span>
      </PageHead>
      <NetWorthChart />
      <InvestmentSection full />
      {TYPES.map(({ type, label }) => {
        const list = snapshot.accounts.filter(
          (a) => a.type === type && !a.id.startsWith(HISTORY_PREFIX),
        );
        if (list.length === 0) return null;
        return (
          <Card
            key={type}
            title={label}
            aside={<span className="num muted small">{formatDollars(netWorth(list))}</span>}
            flush
          >
            <Scroll>
              <table className="t accounts-grid">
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
                      <td className="muted institution">{a.institution}</td>
                      <td className="muted source">{sourceLabel(a.source)}</td>
                      <td className={`num r balance ${a.balanceCents < 0 ? "neg" : ""}`}>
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
