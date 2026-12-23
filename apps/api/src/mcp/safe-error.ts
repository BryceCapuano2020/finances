import { shortMessage } from "@finances/core";

const SECRETS: [RegExp, string][] = [
  [/\bBearer\s+[^\s"',}]+/gi, "Bearer [removed]"],
  [
    /((?:token|secret|code|state|password|key|authorization)["']?\s*[=:]\s*["']?)[^\s"'&,}]+/gi,
    "$1[removed]",
  ],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[removed]"],
  [/[\w~+/=.-]{24,}/g, "[removed]"],
];

/** A source's error can quote a response body, so secrets go before it is cut and returned. */
export const safeError = (error: string) =>
  shortMessage(SECRETS.reduce((text, [secret, left]) => text.replace(secret, left), error));
