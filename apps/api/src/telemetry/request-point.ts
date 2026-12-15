import type { RequestPoint } from "@finances/core";

export const requestPoint = (fields: Omit<RequestPoint, "kind">): RequestPoint => ({
  ...fields,
  kind: "request",
});
