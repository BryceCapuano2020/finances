import { neverPostedIds, todayIso } from "@finances/core";
import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { DataContext } from "../data.tsx";
import { coreSnapshot } from "../lib/merchant.ts";
import { leaveRef } from "../lib/motion.ts";
import { ghostCompletion, type PaletteItem, paletteKey, paletteResults } from "../lib/palette.ts";
import { listedRows } from "../lib/transactionFilters.ts";
import { useLayer } from "./useLayer.ts";
import { usePaletteRun } from "./usePaletteRun.ts";

export const CommandPalette = ({ onClose }: { onClose: () => void }) => {
  const data = useContext(DataContext);
  const snapshot = data?.snapshot;
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const dismiss = useLayer(onClose);
  const results = paletteResults(text, {
    today: data?.today ?? todayIso(),
    transactions: snapshot ? listedRows(snapshot) : [],
    accounts: snapshot?.accounts ?? [],
    categories: snapshot?.categories ?? [],
    ...(snapshot ? { neverPosted: neverPostedIds(coreSnapshot(snapshot)) } : {}),
  });
  const index = Math.min(active, Math.max(0, results.length - 1));

  useLayoutEffect(() => {
    input.current?.focus();
  }, []);

  const runCommand = usePaletteRun();
  const ghost = ghostCompletion(text, results);

  const go = (item: PaletteItem) => {
    if (item.command) runCommand(item.command);
    else window.location.hash = item.href;
    onClose();
  };

  return (
    <>
      <button
        ref={leaveRef}
        type="button"
        className="scrim"
        aria-label="Close search"
        tabIndex={-1}
        onClick={dismiss}
      />
      <div
        ref={leaveRef}
        className="palette"
        role="dialog"
        aria-label="Search"
        data-layer="palette"
      >
        <div className="palette-field">
          {ghost ? (
            <span className="palette-ghost" aria-hidden="true">
              <span className="palette-ghost-typed">{text}</span>
              {ghost.slice(text.length)}
            </span>
          ) : null}
          <input
            ref={input}
            className="palette-input"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? `${listId}-${index}` : undefined}
            aria-label="Search pages, merchants and actions"
            placeholder="Search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive(Math.min(results.length - 1, index + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive(Math.max(0, index - 1));
              } else if (e.key === "Tab" && !e.shiftKey && ghost) {
                e.preventDefault();
                setText(ghost);
                setActive(0);
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                const pick = results[index];
                if (pick) go(pick);
              }
            }}
          />
        </div>
        <div
          className="palette-list"
          id={listId}
          role="listbox"
          aria-label="Results"
          onMouseDown={(e) => e.preventDefault()}
        >
          {results.map((r, i) => (
            <button
              key={paletteKey(r)}
              type="button"
              id={`${listId}-${i}`}
              className={`menu-option ${i === index ? "on" : ""}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === index}
              ref={i === index ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseMove={() => setActive(i)}
              onClick={() => go(r)}
            >
              <span>
                {r.label}
                {r.tag ? <span className="tag quiet">{r.tag}</span> : null}
                {r.why ? (
                  <span className="bank-hit muted small">
                    {r.why.before}
                    <mark>{r.why.match}</mark>
                    {r.why.after}
                  </span>
                ) : null}
              </span>
              <span className="muted small">
                {r.hint}
                {r.amount ? (
                  <>
                    {" "}
                    <span className={r.amount.tone}>{r.amount.text}</span>
                  </>
                ) : null}
              </span>
            </button>
          ))}
          {results.length === 0 ? <p className="muted pad">No results</p> : null}
        </div>
      </div>
    </>
  );
};
