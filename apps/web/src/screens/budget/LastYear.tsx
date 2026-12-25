import { periodCompareAvailability, periodOf } from "@finances/core";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { usePreferences } from "../../hooks/usePreferences.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { Switch } from "./Switch.tsx";

export const LastYear = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const { values, save } = usePreferences();
  const toast = useToast();
  const [error, run] = useAction();
  const { lastYear: available } = periodCompareAvailability(
    coreSnapshot(webSnapshot),
    periodOf("month", today),
    today,
    historyFrom,
  );
  const on = values.compareTo === "lastYear";
  const flip = () => {
    const previous = values.compareTo;
    return run(async () => {
      await save({ compareTo: on ? "usual" : "lastYear" });
      toast.show(`Compare with last year ${on ? "off" : "on"}`, {
        label: "Undo",
        run: () => run(() => save({ compareTo: previous })),
      });
    });
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--s3)" }}>
      <Switch
        label="Compare with last year"
        name="Compare with last year"
        checked={on}
        disabled={!on && !available}
        onChange={flip}
      />
      {available ? null : <span className="tag quiet">Not available</span>}
      <ErrorText message={error} />
    </div>
  );
};
