import { ErrorText } from "../../components/ErrorText.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Card } from "../../components/ui.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { usePreferences } from "../../hooks/usePreferences.ts";
import { Switch } from "../budget/Switch.tsx";

export const DisplayCard = () => {
  const { values, save } = usePreferences();
  const toast = useToast();
  const [error, run] = useAction();

  const setCents = (showCents: boolean) =>
    run(async () => {
      await save({ showCents });
      toast.show(showCents ? "Cents shown" : "Cents hidden", {
        label: "Undo",
        run: () => run(() => save({ showCents: !showCents })),
      });
    });

  return (
    <Card title="Display">
      <Switch
        label="Show cents"
        name="Show cents"
        checked={values.showCents}
        onChange={() => setCents(!values.showCents)}
      />
      <ErrorText message={error} />
    </Card>
  );
};
