const ROWS: [string, string][] = [
  ["Ctrl K", "Search everything"],
  ["/", "Focus search"],
  ["g then d, a, t, c, b, o, r, k, n", "Go to a page"],
  ["j and k", "Move through transactions"],
  ["r", "Mark reviewed"],
  ["c", "Pick a category"],
  ["Left and right", "Previous or next in Review"],
  ["z", "Undo"],
  ["?", "This list"],
];

export const ShortcutSheet = ({ onClose }: { onClose: () => void }) => (
  <>
    <button
      type="button"
      className="scrim"
      aria-label="Close shortcuts"
      tabIndex={-1}
      onClick={onClose}
    />
    <div className="palette shortcuts" role="dialog" aria-label="Keyboard shortcuts">
      <h2>Shortcuts</h2>
      <dl>
        {ROWS.map(([keys, what]) => (
          <div className="row-between line" key={keys}>
            <dt>{what}</dt>
            <dd className="muted">{keys}</dd>
          </div>
        ))}
      </dl>
    </div>
  </>
);
