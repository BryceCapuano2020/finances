import { Check, Search, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CommandPalette } from "../../components/CommandPalette.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { CategoryPicker } from "../transactions/CategoryPicker.tsx";
import { Candidates } from "./Candidates.tsx";
import { Card, Key } from "./Card.tsx";
import { Insights } from "./Insights.tsx";
import { commandFor } from "./keys.ts";
import { Next } from "./Next.tsx";
import { useReview } from "./useReview.ts";
import "./review.css";

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);

export const Review = () => {
  const { snapshot } = useData();
  const r = useReview();
  const [searching, setSearching] = useState(false);
  const names = useMemo(() => new Map(snapshot.categories.map((c) => [c.id, c])), [snapshot]);
  const accounts = useMemo(() => new Map(snapshot.accounts.map((a) => [a.id, a.name])), [snapshot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const command = commandFor(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          typing: isTyping(e.target),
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

  const total = r.items.length;
  const position = r.cursor === null ? total : r.cursor + 1;
  const suggested = r.item?.suggestions.flatMap((id) => names.get(id) ?? []) ?? [];

  return (
    <div className="rv">
      <button type="button" className="rv-search" onClick={() => setSearching(true)}>
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>Search or jump</span>
        <kbd className="rv-key">⌘K</kbd>
      </button>
      <header className="rv-head">
        <h1 tabIndex={-1}>Review</h1>
        <span className="rv-count num">
          <strong>{position}</strong> of {total}
        </span>
      </header>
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
      {r.item && r.tx ? (
        <>
          <Card
            item={r.item}
            tx={r.tx}
            account={accounts.get(r.tx.accountId) ?? ""}
            category={r.tx.categoryId ? names.get(r.tx.categoryId) : suggested[0]}
            suggested={suggested}
            onCommand={r.dispatch}
          />
          {r.mode === "picker" ? (
            <div className="rv-pop">
              <CategoryPicker
                categories={snapshot.categories.filter((c) => !c.disabled)}
                onPick={(c) => r.setCategory(c.id)}
                onClose={() => r.dispatch({ type: "close" })}
              />
            </div>
          ) : null}
          {r.mode === "payback" ? (
            <Candidates
              list={r.candidates}
              suggestedId={r.item.link?.chargeId}
              onPick={(index) => r.dispatch({ type: "candidate", index })}
              onNone={() => r.dispatch({ type: "noMatch" })}
            />
          ) : null}
        </>
      ) : (
        <div className="rv-card rv-done">
          <Check size={20} strokeWidth={1.75} aria-hidden="true" />
          {total === 0 ? "Nothing to review" : "All reviewed"}
        </div>
      )}
      <ErrorText message={r.error} />
      <Next items={r.items} live={r.live} cursor={r.cursor} categories={names} onGo={r.go} />
      <Insights />
      <footer className="rv-foot">
        <button type="button" className="rv-action" onClick={() => r.dispatch({ type: "next" })}>
          <Key>J</Key>
          Next
        </button>
        <button type="button" className="rv-action" onClick={() => r.dispatch({ type: "prev" })}>
          <Key>K</Key>
          Previous
        </button>
        <button type="button" className="rv-action" onClick={() => r.dispatch({ type: "undo" })}>
          <Undo2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <Key>⌘Z</Key>
          Undo
        </button>
      </footer>
      {searching ? <CommandPalette onClose={() => setSearching(false)} /> : null}
    </div>
  );
};
