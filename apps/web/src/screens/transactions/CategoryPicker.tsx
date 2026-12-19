import type { Category } from "@finances/core";
import { useRef, useState } from "react";
import { filterCategories } from "../../lib/merchant.ts";
import { leaveRef } from "../../lib/motion.ts";
import { restoreFocus } from "../../lib/restoreFocus.ts";

export const CategoryPicker = ({
  categories,
  onPick,
  onClose,
}: {
  categories: Category[];
  onPick: (category: Category) => void;
  onClose: () => void;
}) => {
  const opener = useRef(document.activeElement);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const matches = filterCategories(categories, text);
  const index = Math.min(active, Math.max(0, matches.length - 1));
  return (
    <div ref={leaveRef} className="picker" role="dialog" aria-label="Pick a category">
      <input
        // biome-ignore lint/a11y/noAutofocus: the picker opens from a keypress and needs focus
        autoFocus
        className="picker-input"
        aria-label="Category"
        placeholder="Type to filter"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            onClose();
            restoreFocus(opener.current);
          } else if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
            restoreFocus(opener.current);
          } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const pick = matches[index];
            if (pick) onPick(pick);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive(Math.min(matches.length - 1, index + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive(Math.max(0, index - 1));
          }
        }}
      />
      <ul id="picker-list" className="picker-list" aria-label="Categories">
        {matches.map((c, i) => (
          <li key={c.id}>
            <button
              type="button"
              tabIndex={-1}
              className={i === index ? "on" : ""}
              aria-current={i === index}
              onClick={() => onPick(c)}
            >
              {c.name} <span className="muted small">{c.group}</span>
            </button>
          </li>
        ))}
        {matches.length === 0 ? <li className="muted small pad">No match</li> : null}
      </ul>
    </div>
  );
};
