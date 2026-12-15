import { useEffect } from "react";
import { codeFromMessage } from "../telemetry/errors.ts";
import { reportError } from "../telemetry/index.ts";

export const ErrorText = ({ message }: { message: string }) => {
  useEffect(() => {
    if (message) reportError(codeFromMessage(message), { surface: "alert" });
  }, [message]);
  return message ? (
    <p className="neg small" role="alert">
      {message}
    </p>
  ) : null;
};
