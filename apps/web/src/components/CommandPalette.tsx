import { useContext, useLayoutEffect, useRef, useState } from "react";
import { DataContext } from "../data.tsx";
import { paletteResults } from "../lib/palette.ts";
import { useLayer } from "./useLayer.ts";

export const CommandPalette = ({ onClose }: { onClose: () => void }) => {
  const snapshot = useContext(DataContext)?.snapshot;
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dismiss = useLayer(onClose);
  const results = paletteResults(text, {
    transactions: snapshot?.transactions ?? [],
    accounts: snapshot?.accounts ?? [],
    categories: snapshot?.categories ?? [],
  });
  const index = Math.min(active, Math.max(0, results.length - 1));

  useLayoutEffect(() => {
    input.current?.focus();
  }, []);

  const go = (href: string) => {
    window.location.hash = href;
    onClose();
  };

  return (
    <>
      <button
        type="button"
        className="scrim"
        aria-label="Close search"
        tabIndex={-1}
        onClick={dismiss}
      />
      <div className="palette" role="dialog" aria-label="Search" data-layer="palette">
        <input
          ref={input}
          className="palette-input"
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
            } else if (e.key === "Enter") {
              const pick = results[index];
              if (pick) go(pick.href);
            }
          }}
        />
        <div className="palette-list">
          {results.map((r, i) => (
            <button
              key={`${r.kind}-${r.href}-${r.hint}`}
              type="button"
              className={`menu-option ${i === index ? "on" : ""}`}
              aria-current={i === index}
              ref={i === index ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseMove={() => setActive(i)}
              onClick={() => go(r.href)}
            >
              <span>{r.label}</span>
              <span className="muted small">{r.hint}</span>
            </button>
          ))}
          {results.length === 0 ? <p className="muted pad">No results</p> : null}
        </div>
      </div>
    </>
  );
};
