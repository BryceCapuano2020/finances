import { useCallback, useEffect, useRef } from "react";
import { leaveRef } from "../lib/motion.ts";
import { CHORDS } from "../lib/palette.ts";
import { modKeyLabel } from "../lib/platform.ts";
import { useLayer } from "./useLayer.ts";

type Row = [keys: string[], label: string];

interface Group {
  title: string;
  rows: Row[];
}

const anywhere = (): Group => ({
  title: "Anywhere",
  rows: [
    [[`${modKeyLabel()}K`], "Search"],
    [[`${modKeyLabel()}Z`], "Undo while the toast shows"],
    [["Esc"], "Close"],
    [["?"], "This list"],
  ],
});

const GO_TO: Group = {
  title: "Go to",
  rows: CHORDS.map((c): Row => [["G", c.key.toUpperCase()], c.label]),
};

const PAGE_GROUPS: Record<string, Group> = {
  "/spending/transactions": {
    title: "Transactions",
    rows: [
      [["J", "K"], "Next, previous"],
      [["Enter"], "Open"],
      [["R"], "Mark reviewed"],
      [["C"], "Category"],
      [["/"], "Filter"],
    ],
  },
  "/settings/rules": {
    title: "Rules",
    rows: [[["↑", "↓"], "Move rule"]],
  },
  "/review": {
    title: "Review",
    rows: [
      [["E"], "Confirm"],
      [["X"], "Exclude"],
      [["R"], "Save rule"],
      [["O"], "Category"],
      [["1", "2", "3"], "Pick a suggestion"],
      [["←", "→"], "Previous, next"],
    ],
  },
};

const shortcutGroups = (route: string): Group[] => {
  const page = PAGE_GROUPS[route];
  return page ? [page, anywhere(), GO_TO] : [anywhere(), GO_TO];
};

export const ShortcutSheet = ({ route, onClose }: { route: string; onClose: () => void }) => {
  const dialog = useRef<HTMLDivElement | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => {
    dialog.current = el;
    return leaveRef(el);
  }, []);
  const dismiss = useLayer(onClose);
  useEffect(() => dialog.current?.focus(), []);
  return (
    <>
      <button
        ref={leaveRef}
        type="button"
        className="scrim"
        aria-label="Close shortcuts"
        tabIndex={-1}
        onClick={dismiss}
      />
      <div
        ref={attach}
        className="palette shortcuts"
        role="dialog"
        aria-label="Keyboard shortcuts"
        data-layer="help"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard focusable
        tabIndex={0}
      >
        <h2>Shortcuts</h2>
        {shortcutGroups(route).map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.rows.map(([keys, what]) => (
                <div className="row-between line" key={what}>
                  <dt>{what}</dt>
                  <dd>
                    {keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
};
