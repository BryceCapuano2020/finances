import { formatCents, formatDollars, groupAccounts } from "@finances/core";
import { NetWorthChart } from "../components/NetWorthChart.tsx";
import { Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { sourceLabel } from "../lib/labels.ts";
import { netWorth } from "../lib/networth.ts";
import { InvestmentSection } from "./investments/InvestmentSection.tsx";

const HISTORY_PREFIX = "monarch:history-";

export const Accounts = () => {
  const { snapshot } = useData();
  const { assets, debts } = groupAccounts(
    snapshot.accounts.filter((a) => !a.id.startsWith(HISTORY_PREFIX)),
  );
  return (
    <>
      <PageHead title="Accounts" />
      <NetWorthChart />
      <InvestmentSection full />
      {[
        { label: "Assets", list: assets },
        { label: "Debts", list: debts },
      ].map(({ label, list }) => {
        if (list.length === 0) return null;
        return (
          <Card
            key={label}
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
