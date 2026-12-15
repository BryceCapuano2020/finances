import {
  displayPagePreferences,
  PREFERENCES,
  type PreferenceKey,
  type Preferences,
} from "@finances/core";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useAction } from "../hooks/useAction.ts";
import { usePreferences } from "../hooks/usePreferences.ts";
import { PreferenceControl, type PreferenceValue } from "./display/PreferenceControl.tsx";

export const Display = () => {
  const { values, save } = usePreferences();
  const toast = useToast();
  const [error, run] = useAction();

  const change = (key: PreferenceKey, next: PreferenceValue) => {
    const previous = values[key];
    return run(async () => {
      await save({ [key]: next } as Partial<Preferences>);
      toast.show(
        `${PREFERENCES[key].label} ${next === false ? "off" : next === true ? "on" : "saved"}`,
        {
          label: "Undo",
          run: () => run(() => save({ [key]: previous } as Partial<Preferences>)),
        },
      );
    });
  };

  return (
    <>
      <PageHead stable title="Display" />
      <Card title="Money">
        <div className="pref-list">
          {displayPagePreferences().map((key) => (
            <PreferenceControl
              key={key}
              name={key}
              value={values[key]}
              onChange={(next) => change(key, next)}
            />
          ))}
        </div>
        <ErrorText message={error} />
      </Card>
    </>
  );
};
