import { shortMessage } from "@finances/core";

/** Words our own source code wrote, up to where a response body or a caller's value starts. */
const OURS = /^(?:MCP|Monarch) [^:{<["=]*/;

/** A source's error can quote a response body, which can hold a secret in any shape. */
export const safeError = (error: string) =>
  shortMessage(OURS.exec(error)?.[0].trim() ?? "Sync failed");
