import { ChevronDown, Plus } from "lucide-react";
import { useEffect } from "react";
import { Button } from "../components/Button.tsx";
import { Chip } from "../components/Chip.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { roomIcon } from "../components/nav.ts";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { usePlaidConnect } from "../hooks/usePlaidConnect.ts";
import { ADD_BANK } from "../lib/copy.ts";
import { type RoomId, roomOf } from "../lib/hashRoute.ts";
import { type ItemKind, itemView, needsAttention, type PlaidItem } from "../lib/plaid.ts";
import { useRoute } from "../router.ts";

const ABOUT: Record<Exclude<RoomId, "settings">, string> = {
  spending: "Spending and cash flow",
  review: "New transactions to check",
  budget: "Monthly plan and bills",
  wealth: "Balances and net worth",
};

const CHECK_MS = 5_000;
const MOVING = new Set<ItemKind>(["gathering", "linking", "ready", "synced"]);

const focusLostToBody = () =>
  requestAnimationFrame(() => {
    if (document.activeElement === document.body)
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  });

const Waiting = ({ item, nowMs }: { item: PlaidItem; nowMs: number }) => {
  const { label, tone } = itemView(item, nowMs);
  return (
    <>
      <p>
        {item.institutionName} <Chip tone={tone}>{label}</Chip>
      </p>
      <a className="btn primary" href="#/settings/connections">
        Connections
      </a>
    </>
  );
};

export const FirstRun = () => {
  const room = roomOf(useRoute());
  const { plaidItems, nowMs, takeIn } = useData();
  const { error, detail, connect, busy } = usePlaidConnect();
  const bank = plaidItems.find((item) => needsAttention(item, nowMs)) ?? plaidItems[0];
  const moving = plaidItems.some((item) => MOVING.has(itemView(item, nowMs).kind));
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => void takeIn().catch(() => undefined), CHECK_MS);
    return () => clearInterval(timer);
  }, [moving, takeIn]);
  const waiting = !!bank;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cleanup runs as the content is replaced
  useEffect(
    () => () => {
      focusLostToBody();
    },
    [waiting],
  );
  if (!room || room.id === "settings") return null;
  const Icon = roomIcon(room);
  return (
    <>
      <PageHead title={room.label} />
      <div className="empty">
        <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
        {bank ? (
          <Waiting item={bank} nowMs={nowMs} />
        ) : (
          <>
            <p className="muted">{ABOUT[room.id]}</p>
            <Button
              variant="primary"
              aria-disabled={busy}
              onClick={() => !busy && connect("banking")}
            >
              <Plus size={14} aria-hidden="true" strokeWidth={2} />
              {ADD_BANK}
            </Button>
            <ErrorText message={error} />
            {error && detail ? (
              <details>
                <summary>
                  Details <ChevronDown size={14} aria-hidden="true" strokeWidth={2} />
                </summary>
                <p className="muted small">{detail}</p>
              </details>
            ) : null}
          </>
        )}
      </div>
    </>
  );
};
