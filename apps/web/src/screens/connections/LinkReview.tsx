import {
  Check,
  ChevronDown,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { type LinkProgress, useLinkReview } from "../../hooks/useLinkReview.ts";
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
  <div className="px-done">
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

const Linking = ({
  name,
  progress,
  busy,
  onFinish,
}: {
  name: string;
  progress: LinkProgress;
  busy: boolean;
  onFinish: () => void;
}) => (
  <div className="px-done px-linking" aria-live="polite">
    <span className="px-ico">
      {progress.error ? (
        <TriangleAlert aria-hidden="true" strokeWidth={2} />
      ) : (
        <LoaderCircle aria-hidden="true" strokeWidth={2} />
      )}
    </span>
    <h2>{progress.error ? "Linking stopped" : `Linking ${name}`}</h2>
    <div className="px-label">Moving history</div>
    <div
      className="px-prog"
      role="progressbar"
      aria-label="Moving history"
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.done}
    >
      <i style={{ width: `${progress.total ? (100 * progress.done) / progress.total : 0}%` }} />
    </div>
    {progress.error ? (
      <>
        <ErrorText message={progress.error} />
        <Button variant="primary" disabled={busy} onClick={onFinish}>
          <RefreshCw aria-hidden="true" strokeWidth={2} />
          Finish linking
        </Button>
      </>
    ) : null}
  </div>
);

export const LinkReview = () => {
  const itemId = useLocation().params.get("item") ?? "";
  const { plaidItems } = useData();
  const name = plaidItems.find((i) => i.itemId === itemId)?.institutionName ?? "Review link";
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
        {status === "linking" ? (
          <Linking
            name={name}
            progress={review.progress}
            busy={review.busy}
            onFinish={review.finishLinking}
          />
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
            <div className="px-bar">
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
