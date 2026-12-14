import { Check, ChevronDown, CircleCheck, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useLinkReview } from "../../hooks/useLinkReview.ts";
import { useLocation } from "../../router.ts";
import "./connections.css";
import { ReviewAccount } from "./ReviewAccount.tsx";

const NOTES = [
  "Nothing is saved until Confirm.",
  "Matched rows keep the category, notes and tags already on the ledger row.",
  "Unmatched rows stay and are flagged for review.",
  "Discard removes the link and saves nothing.",
];

const Done = ({ saved, name }: { saved: boolean; name: string }) => (
  <div className="done">
    <span className="px-ico">
      {saved ? (
        <CircleCheck aria-hidden="true" strokeWidth={2} />
      ) : (
        <Trash2 aria-hidden="true" strokeWidth={2} />
      )}
    </span>
    <h2>{saved ? `${name} linked` : "Link discarded"}</h2>
    <a className="btn" href="#/settings/connections">
      Back to Connections
    </a>
  </div>
);

export const LinkReview = () => {
  const itemId = useLocation().params.get("item") ?? "";
  const { plaidItems } = useData();
  const [name] = useState(
    () => plaidItems.find((i) => i.itemId === itemId)?.institutionName ?? "Review link",
  );
  const review = useLinkReview(itemId);
  const { preview, status, missing } = review;
  return (
    <>
      <PageHead title={name}>
        {preview ? (
          <span className="px-found">
            <Chip tone="accent">
              <RefreshCw size={12} aria-hidden="true" strokeWidth={2} />
              {preview.accounts.length} {preview.accounts.length === 1 ? "account" : "accounts"}{" "}
              found
            </Chip>
          </span>
        ) : null}
      </PageHead>
      <div className="px">
        <details className="px-details">
          <summary>
            Details <ChevronDown aria-hidden="true" strokeWidth={2} />
          </summary>
          <ul>
            {NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
        {status === "loading" ? <p className="muted pad">Loading</p> : null}
        {status === "failed" ? (
          <div className="empty" role="alert">
            <h2>Can't load</h2>
            <Button variant="primary" onClick={review.retry}>
              Retry
            </Button>
          </div>
        ) : null}
        {status === "saved" || status === "discarded" ? (
          <Done saved={status === "saved"} name={name} />
        ) : null}
        {status === "ready" && preview ? (
          <>
            {preview.accounts.map((a) => (
              <ReviewAccount
                key={a.plaidAccount}
                account={a}
                pick={review.picks[a.plaidAccount]}
                accepted={review.accepted}
                nameOf={review.nameOf}
                onPick={(value) => review.pick(a.plaidAccount, value)}
                onToggleLikely={review.toggleLikely}
              />
            ))}
            <ErrorText message={review.error} />
            <div className="bar-actions">
              {missing > 0 ? (
                <Chip tone="caution">
                  <TriangleAlert size={12} aria-hidden="true" strokeWidth={2} />
                  {missing} {missing === 1 ? "needs" : "need"} a match
                </Chip>
              ) : (
                <Chip tone="pos">
                  <Check size={12} aria-hidden="true" strokeWidth={2} />
                  Ready
                </Chip>
              )}
              <div className="acts">
                <Button className="danger" disabled={review.busy} onClick={review.discard}>
                  <Trash2 aria-hidden="true" strokeWidth={2} />
                  Discard
                </Button>
                <Button
                  variant="primary"
                  disabled={missing > 0 || review.busy}
                  onClick={review.confirm}
                >
                  <Check aria-hidden="true" strokeWidth={2} />
                  Confirm
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
};
