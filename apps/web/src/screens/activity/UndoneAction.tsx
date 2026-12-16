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
    <span className="act-chip">
      Undone{time ? <span className="act-long"> {time}</span> : null}
    </span>
    {onRedo ? (
      <Button disabled={busy} aria-label={`Redo ${label}`} onClick={onRedo}>
        Redo
      </Button>
    ) : null}
  </span>
);
