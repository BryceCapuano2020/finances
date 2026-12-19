import { headlineFigures } from "@finances/core";
import { Check, ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useRef } from "react";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { formatNet } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { leaveRef } from "../../lib/motion.ts";
import { modKeyLabel } from "../../lib/platform.ts";
import { action } from "../../telemetry/action.ts";
import { CategoryPicker } from "../transactions/CategoryPicker.tsx";
import { Card, Key } from "./Card.tsx";
import type { ReviewTransaction } from "./contract.ts";
import { Insights } from "./Insights.tsx";
import { type Command, commandFor } from "./keys.ts";
import { Next } from "./Next.tsx";
import { pickerOrder } from "./order.ts";
import { paidBackCents } from "./paidBack.ts";
import { linkFor, patchFor, spentPreview } from "./preview.ts";
import { useFocusKeeper } from "./useFocusKeeper.ts";
import { useReview } from "./useReview.ts";
import "./review.css";

const CHORD_MS = 1000;
const RETAP_MS = 120;
const RETAP_TOUCH_MS = 300;
const RETAP_PX = 12;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);

export const Review = () => {
  const { snapshot, today, historyFrom } = useData();
  const r = useReview();
  const lastG = useRef(Number.NEGATIVE_INFINITY);
  const lastClick = useRef({ x: 0, y: 0, at: -RETAP_MS });
  const downId = useRef<string | undefined>(undefined);
  const repeating = useRef(false);
  const pointerType = useRef("mouse");
  const press = (command: Command, event?: MouseEvent<HTMLElement>) => {
    if (event) {
      const now = event.timeStamp;
      const last = lastClick.current;
      lastClick.current = { x: event.clientX, y: event.clientY, at: now };
      const window = pointerType.current === "touch" ? RETAP_TOUCH_MS : RETAP_MS;
      const same = Math.hypot(event.clientX - last.x, event.clientY - last.y) < RETAP_PX;
      if (event.detail > 1) return;
      if (event.detail === 0 && repeating.current) return;
      if (downId.current !== undefined && downId.current !== r.tx?.id) return;
      if (same && now - last.at < window) return;
    }
    r.dispatch(command);
  };
  const wasPicker = useRef(false);
  const pickerTx = useRef<string | undefined>(undefined);
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useFocusKeeper(root, ".rv-stage .rv-card");
  const currentId = useRef(r.tx?.id);
  currentId.current = r.tx?.id;
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      pointerType.current = e.pointerType;
      downId.current = currentId.current;
    };
    const key = (e: KeyboardEvent) => {
      repeating.current = e.repeat;
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("keydown", key, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("keydown", key, true);
    };
  });
  const names = useMemo(() => new Map(snapshot.categories.map((c) => [c.id, c])), [snapshot]);
  const links = snapshot.paybackLinks ?? [];
  const byId = useMemo(
    () => new Map(snapshot.transactions.map((t) => [t.id, t as ReviewTransaction])),
    [snapshot.transactions],
  );
  const accounts = useMemo(() => new Map(snapshot.accounts.map((a) => [a.id, a.name])), [snapshot]);

  useEffect(() => {
    if (r.mode !== "picker") return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest(".rv-pop, [data-other]"))
        r.dispatch({ type: "close" });
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  });

  useEffect(() => {
    if (wasPicker.current && r.mode === "card") {
      const moved = r.tx?.id !== pickerTx.current;
      stage.current
        ?.querySelector<HTMLElement>(moved ? ".rv-inline .rv-action" : "[data-other]")
        ?.focus();
    }
    wasPicker.current = r.mode === "picker";
    pickerTx.current = r.tx?.id;
  }, [r.mode, r.tx?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const chord = e.timeStamp - lastG.current < CHORD_MS;
      lastG.current = e.key === "g" && !isTyping(e.target) ? e.timeStamp : Number.NEGATIVE_INFINITY;
      const command = commandFor(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
          typing: isTyping(e.target),
          chord,
          repeat: e.repeat,
        },
        r.mode,
      );
      if (!command) return;
      e.preventDefault();
      e.stopPropagation();
      r.dispatch(command);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const spent = useMemo(
    () => headlineFigures(coreSnapshot(snapshot), today, historyFrom).spentCents,
    [snapshot, today, historyFrom],
  );
  const total = r.items.length;
  const suggested = r.item?.suggestions.flatMap((id) => names.get(id) ?? []) ?? [];
  const keepActiveVisible = () =>
    requestAnimationFrame(() =>
      stage.current
        ?.querySelector('.rv-pop [aria-current="true"]')
        ?.scrollIntoView({ block: "nearest" }),
    );

  return (
    <div className="rv" ref={root}>
      <header className="rv-head">
        <h1 tabIndex={-1}>Review</h1>
        {r.remaining > 0 ? (
          <span className="rv-count num">
            <strong>{r.remaining}</strong> to review
          </span>
        ) : null}
      </header>
      {total > 0 ? (
        <div className="rv-foot">
          <button
            type="button"
            className="rv-action"
            disabled={r.cursor === null || r.cursor === 0}
            aria-label="Previous"
            {...action("review.previous")}
            aria-keyshortcuts="ArrowLeft ArrowUp K"
            onClick={() => r.dispatch({ type: "prev" })}
          >
            <Key>←</Key>
            <ChevronLeft className="rv-chevron" size={20} strokeWidth={1.75} aria-hidden="true" />
            <span className="rv-text" aria-hidden="true">
              Previous
            </span>
          </button>
          <button
            type="button"
            className="rv-action"
            disabled={r.cursor === null || r.cursor === total - 1}
            aria-label="Next"
            {...action("review.next")}
            aria-keyshortcuts="ArrowRight ArrowDown J"
            onClick={() => r.dispatch({ type: "next" })}
          >
            <Key>→</Key>
            <ChevronRight className="rv-chevron" size={20} strokeWidth={1.75} aria-hidden="true" />
            <span className="rv-text" aria-hidden="true">
              Next
            </span>
          </button>
          <div
            className="rv-progress"
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={r.done.filter(Boolean).length}
          >
            {r.items.map((item, i) => (
              <span
                key={item.transaction.id}
                className={r.done[i] ? "done" : i === r.cursor ? "current" : ""}
              />
            ))}
          </div>
          <button
            type="button"
            className="rv-action rv-undo"
            disabled={r.depth === 0}
            aria-label="Undo"
            {...action("review.undo")}
            aria-keyshortcuts="Meta+Z Control+Z"
            onClick={() => r.dispatch({ type: "undo" })}
          >
            <Undo2 size={14} strokeWidth={1.75} aria-hidden="true" />
            <Key>{`${modKeyLabel()}Z`}</Key>
            <span className="rv-text" aria-hidden="true">
              Undo
            </span>
          </button>
        </div>
      ) : null}
      <div className="rv-stage" ref={stage}>
        {r.item && r.tx ? (
          <>
            <Card
              key={r.tx.id}
              item={r.item}
              reviewed={r.cursor !== null && r.done[r.cursor] === true}
              charge={r.item.match ? byId.get(r.item.match.chargeId) : undefined}
              paidBack={paidBackCents(r.tx, links, byId)}
              tx={r.tx}
              account={accounts.get(r.tx.accountId) ?? ""}
              category={r.tx.categoryId ? names.get(r.tx.categoryId) : undefined}
              suggested={suggested}
              onCommand={press}
              previewOf={(command) => {
                const patch = r.item && r.tx ? patchFor(command, r.item, r.tx) : null;
                return patch && r.tx
                  ? spentPreview(
                      snapshot,
                      today,
                      historyFrom,
                      r.tx,
                      patch,
                      r.item ? linkFor(command, r.item) : undefined,
                    )
                  : null;
              }}
            />
            {r.mode === "picker" ? (
              // biome-ignore lint/a11y/noStaticElementInteractions: scrolls the picker's active row into view
              <div ref={leaveRef} className="rv-pop" onKeyDown={keepActiveVisible}>
                <CategoryPicker
                  categories={pickerOrder(
                    snapshot.categories.filter((c) => !c.disabled),
                    r.tx.amountCents,
                    r.item.suggestions,
                  )}
                  onPick={(c) => r.setCategory(c.id)}
                  onClose={() => r.dispatch({ type: "close" })}
                />
              </div>
            ) : null}
          </>
        ) : (
          <div className="rv-card rv-done" tabIndex={-1}>
            <Check size={20} strokeWidth={1.75} aria-hidden="true" />
            <div className="rv-fig">
              <span className="label">Reviewed</span>
              <span className="num value">{r.done.filter(Boolean).length}</span>
            </div>
            <div className="rv-fig">
              <span className="label">Spent</span>
              <span className="num value">{formatNet(spent)}</span>
            </div>
          </div>
        )}
      </div>
      <ErrorText message={r.error} />
      <Next
        items={r.items}
        live={r.live}
        done={r.done}
        cursor={r.cursor}
        categories={names}
        onGo={r.go}
      />
      <Insights />
    </div>
  );
};
