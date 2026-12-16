import { waitingBanks } from "@finances/core";
import { Inbox, RefreshCw } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { StatusChip } from "../../components/StatusChip.tsx";
import { useData } from "../../data.tsx";
import { itemView } from "../../lib/plaid.ts";
import { AccountLogo } from "../accounts/AccountLogo.tsx";

const linkReviewHash = (itemId: string) =>
  `/settings/connections/review?item=${encodeURIComponent(itemId)}&from=review`;

export const Banks = () => {
  const { plaidItems, nowMs } = useData();
  const waiting = waitingBanks(plaidItems);
  if (waiting.length === 0) return null;
  return (
    <section className="rv-banks" aria-labelledby="rv-banks-title">
      <h2 id="rv-banks-title">Banks</h2>
      <ul>
        {waiting.map((item) => {
          const view = itemView(item, nowMs);
          const finishing = item.button === "Finish linking";
          return (
            <li key={item.itemId} className="rv-bank">
              <AccountLogo institution={item.institutionName} />
              <b>{item.institutionName}</b>
              <StatusChip
                icon={finishing ? RefreshCw : Inbox}
                label={view.label}
                tone={view.tone}
              />
              <Button
                variant="primary"
                onClick={() => {
                  window.location.hash = linkReviewHash(item.itemId);
                }}
              >
                {item.button}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
