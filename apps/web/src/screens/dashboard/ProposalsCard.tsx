import { formatDollars } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { latestRun } from "../../lib/sleeve.ts";

export const ProposalsCard = () => {
  const { runs } = useData();
  const proposals = latestRun(runs)?.proposals ?? [];
  return (
    <Card title="Sleeve proposals" aside={<span className="tag">PAPER</span>}>
      {proposals.length === 0 ? (
        <p className="muted">No proposals yet.</p>
      ) : (
        <table className="t compact">
          <thead>
            <tr>
              <th scope="col">Side</th>
              <th scope="col">Symbol</th>
              <th scope="col" className="r">
                Notional
              </th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.symbol}>
                <td className={p.side === "buy" ? "pos" : "neg"}>
                  {p.side === "buy" ? "Buy" : "Sell"}
                </td>
                <th scope="row" className="num">
                  {p.symbol}
                </th>
                <td className="num r">{formatDollars(p.notionalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="actions">
        <a className="btn ghost" href="#/sleeve">
          Details
        </a>
      </div>
    </Card>
  );
};
