import {
  Check,
  ChevronDown,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { Figure, shownChange } from "../../components/NetWorth.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useHoldNote } from "../../hooks/useHoldNote.ts";
import { type LinkProgress, useLinkReview } from "../../hooks/useLinkReview.ts";
import { formatDollars } from "../../lib/format.ts";
import { footerText, replaceRows } from "../../lib/plaidReview.ts";
import { useLocation } from "../../router.ts";
import "./connections.css";
import { NewAccounts } from "./NewAccounts.tsx";
import { ReplacedBy } from "./ReplacedBy.tsx";
import { ReviewAccount } from "./ReviewAccount.tsx";

const NOTES = [
  "Nothing is saved until Confirm.",
  "Matched rows keep the category, notes and tags already on the Ingot row.",
  "Unmatched rows stay and are flagged for review.",
];
const DISCARD = {
  first: "Discard removes the link and saves nothing.",
  held: "Discard adds nothing. Add account offers it again.",
};

const Done = ({ saved, held, name }: { saved: boolean; held: boolean; name: string }) => (
  <div className="px-done">
    <span className="px-ico">
      {saved ? (
        <CircleCheck aria-hidden="true" strokeWidth={2} />
      ) : (
        <Trash2 aria-hidden="true" strokeWidth={2} />
      )}
    </span>
    <h2>{saved ? `${name} linked` : held ? "Not added" : "Link discarded"}</h2>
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

const Worth = ({ now, after }: { now: number; after: number | null }) => {
  const change = shownChange(now, after);
  return (
    <section className="px-worth" aria-label="Net worth">
      <Figure label="Net worth now" cents={now} />
      <Figure label="After" cents={after}>
        {change ? (
          <CompareChip
            chip={{
              arrow: change < 0 ? "down" : "up",
              tone: change < 0 ? "neg" : "pos",
              amount: formatDollars(change),
            }}
            versus="now"
          />
        ) : null}
      </Figure>
    </section>
  );
};

export const LinkReview = () => {
  const itemId = useLocation().params.get("item") ?? "";
  const { plaidItems } = useData();
  const name = plaidItems.find((i) => i.itemId === itemId)?.institutionName ?? "Review link";
  const review = useLinkReview(itemId);
  const { preview, status, missing } = review;
  const [discarding, setDiscarding] = useState(false);
  const cards = review.view?.cards.filter((c) => c.ask) ?? [];
  const note = useHoldNote(
    preview,
    cards.some((c) => c.held),
  );
  const rows = preview
    ? replaceRows(preview, review.picks, review.replaced, review.view?.cards ?? [], review.nameOf)
    : [];
  const inRows = new Set(rows.map((r) => r.account.plaidAccount));
  return (
    <>
      <PageHead title={name} />
      <div className="px">
        <details className="px-details">
          <summary>
            Details <ChevronDown aria-hidden="true" strokeWidth={2} />
          </summary>
          <ul>
            {[...NOTES, DISCARD[review.held ? "held" : "first"]].map((note) => (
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
        {status !== "ready" || preview?.accounts.length === 0 ? (
          <ErrorText message={review.error} />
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
          <Done saved={status === "saved"} held={review.held} name={name} />
        ) : null}
        {status === "ready" && preview?.accounts.length === 0 ? (
          <p className="muted pad">Nothing to review</p>
        ) : status === "ready" && preview ? (
          <>
            {rows.length > 0 ? (
              <NewAccounts
                rows={rows}
                accepted={review.accepted}
                onReplace={review.replaceWith}
                onToggleLikely={review.toggleLikely}
              />
            ) : null}
            {cards.map((whole) => (
              <ReplacedBy
                key={whole.id}
                whole={whole}
                note={whole.held ? note : null}
                onAll={(all) => review.chooseAll(whole.id, all)}
              />
            ))}
            {preview.accounts
              .filter((a) => !inRows.has(a.plaidAccount))
              .map((a) => (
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
            <div className="px-bar">
              {review.view?.netWorth ? <Worth {...review.view.netWorth} /> : null}
              {missing > 0 ? (
                <Chip tone="caution">
                  <TriangleAlert size={12} aria-hidden="true" strokeWidth={2} />
                  {footerText(missing)}
                </Chip>
              ) : null}
              {review.error ? (
                <div className="px-bar-error">
                  <ErrorText message={review.error} />
                </div>
              ) : null}
              {discarding ? (
                <div className="acts">
                  <Button disabled={review.busy} onClick={() => setDiscarding(false)}>
                    Cancel
                  </Button>
                  <Button
                    className="danger"
                    disabled={review.busy}
                    onClick={(e) => e.detail > 1 || review.discard()}
                  >
                    <Trash2 aria-hidden="true" strokeWidth={2} />
                    Confirm discard
                  </Button>
                </div>
              ) : (
                <div className="acts">
                  <Button
                    className="danger"
                    disabled={review.busy}
                    onClick={() => setDiscarding(true)}
                  >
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
              )}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
};
