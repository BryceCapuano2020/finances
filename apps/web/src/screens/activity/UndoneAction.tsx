import { Button } from "../../components/Button.tsx";

export const UndoneAction = ({
  time,
  label,
  busy,
  onRedo,
}: {
  time: string | null;
  label: string;
  busy: boolean;
  onRedo: (() => unknown) | undefined;
}) => (
  <span className="act-undone">
    {onRedo ? (
      <span className="act-undone-label" title={time ? `Undone ${time}` : undefined}>
        Undone
      </span>
    ) : (
      <span className="act-undone-label">
        Undone{time ? <span className="act-long"> {time}</span> : null}
      </span>
    )}
    {onRedo ? (
      <Button
        variant="ghost"
        className="act-redo"
        disabled={busy}
        aria-label={`Redo ${label}`}
        onClick={onRedo}
      >
        Redo
      </Button>
    ) : null}
  </span>
);
