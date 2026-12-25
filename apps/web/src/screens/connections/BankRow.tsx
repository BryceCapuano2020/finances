import type { LucideIcon } from "lucide-react";
import {
  ChevronDown,
  CircleCheck,
  CirclePlus,
  Clock,
  CloudOff,
  Inbox,
  KeyRound,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Unplug,
} from "lucide-react";
import type { Ref } from "react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import { StatusChip } from "../../components/StatusChip.tsx";
import { type ItemKind, itemView, type PlaidItem } from "../../lib/plaid.ts";
import { AccountLogo } from "../accounts/AccountLogo.tsx";

const STATE_ICONS: Record<ItemKind, LucideIcon> = {
  synced: CircleCheck,
  gathering: LoaderCircle,
  ready: Inbox,
  linking: LoaderCircle,
  signin: KeyRound,
  expires: Clock,
  down: CloudOff,
  paused: Pause,
  revoked: Unplug,
};

export const BankRow = ({
  item,
  accountCount,
  nowMs,
  expanded,
  unavailable,
  title,
  panel,
  onToggle,
  onReview,
  onSignIn,
  onAddAccounts,
  onResume,
  onRemove,
  ref,
}: {
  item: PlaidItem;
  accountCount: number;
  nowMs: number;
  expanded: boolean;
  unavailable: boolean;
  title: string | undefined;
  panel: React.ReactNode;
  onToggle: () => void;
  onReview: () => void;
  onSignIn: () => void;
  onAddAccounts: () => void;
  onResume: () => void;
  onRemove: () => void;
  ref?: Ref<HTMLDivElement>;
}) => {
  const view = itemView(item, nowMs);
  const StateIcon = STATE_ICONS[view.kind];
  const disabled = { "aria-disabled": unavailable, title } as const;
  const usable = view.kind === "synced" || view.kind === "expires" || view.kind === "paused";
  const review = view.kind === "ready" || (usable && item.waiting && !item.matching);
  const finish = view.kind === "linking" || item.matching;
  return (
    <div
      className={`brow${view.kind === "revoked" ? " revoked" : ""}${view.kind === "gathering" || view.kind === "linking" ? " brow-working" : ""}`}
      ref={ref}
    >
      <div className="brow-who">
        <AccountLogo institution={item.institutionName} />
        <div>
          <b>{item.institutionName}</b>
          <div className="brow-chips">
            <StatusChip icon={StateIcon} label={view.label} tone={view.tone} />
            {item.newAccounts ? (
              <Chip tone="accent">
                <CirclePlus aria-hidden="true" strokeWidth={2} />
                New accounts
              </Chip>
            ) : null}
            {item.awaiting?.length ? <Chip tone="caution">Waiting for the bank</Chip> : null}
          </div>
        </div>
      </div>
      <div className="brow-cell">
        <div className="px-label">{view.metaLabel}</div>
        <div className="v">{view.meta}</div>
        {view.percent === null ? null : (
          <div className="px-prog">
            <i style={{ width: `${view.percent}%` }} />
          </div>
        )}
      </div>
      <div className="brow-cell count">
        <div className="px-label">Accounts</div>
        <div className="v">
          {item.status === "preview" || item.status === "linking" ? "Pending" : accountCount}
        </div>
      </div>
      <div className="brow-acts">
        {review ? (
          <Button variant="primary" onClick={onReview}>
            <Inbox aria-hidden="true" strokeWidth={2} />
            Review
          </Button>
        ) : null}
        {finish ? (
          <Button variant="primary" onClick={onReview}>
            <LoaderCircle aria-hidden="true" strokeWidth={2} />
            Finish linking
          </Button>
        ) : null}
        {view.kind === "signin" ? (
          <Button variant="primary" {...disabled} onClick={() => !unavailable && onSignIn()}>
            <KeyRound aria-hidden="true" strokeWidth={2} />
            Sign in
          </Button>
        ) : null}
        {view.kind === "expires" ? (
          <Button {...disabled} onClick={() => !unavailable && onSignIn()}>
            <RefreshCw aria-hidden="true" strokeWidth={2} />
            Reconnect
          </Button>
        ) : null}
        {item.newAccounts && usable && !review && !finish ? (
          <Button variant="primary" {...disabled} onClick={() => !unavailable && onAddAccounts()}>
            <CirclePlus aria-hidden="true" strokeWidth={2} />
            Add account
          </Button>
        ) : null}
        {view.kind === "paused" ? (
          <Button variant="primary" onClick={onResume}>
            <Play aria-hidden="true" strokeWidth={2} />
            Resume
          </Button>
        ) : null}
        {view.kind === "revoked" ? (
          <Button className="danger" data-remove={item.itemId} onClick={onRemove}>
            <Trash2 aria-hidden="true" strokeWidth={2} />
            Remove
          </Button>
        ) : null}
        <button
          type="button"
          className="px-link"
          aria-expanded={expanded}
          aria-label={`Accounts, ${item.institutionName}`}
          onClick={onToggle}
        >
          Accounts
          <ChevronDown
            aria-hidden="true"
            strokeWidth={2}
            style={{ transform: expanded ? "rotate(180deg)" : "none" }}
          />
        </button>
      </div>
      <Reveal open={expanded}>
        <div className="brow-panel">{panel}</div>
      </Reveal>
    </div>
  );
};
