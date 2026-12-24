import type { View } from "../context.ts";
import { type Op, replay } from "./demo.ts";
import { skippedLabel, undoRefusal } from "./log.ts";

const skippedIn = (body: unknown): number => {
  if (typeof body !== "string" || body === "") return 0;
  return (JSON.parse(body) as { skipped?: unknown[] }).skipped?.length ?? 0;
};

export const activityResult: View = ({ today }, params = {}) => {
  if (params.demo === true) {
    const done = replay((params.ops as Op[] | undefined) ?? [], today);
    return { ok: true, toast: done.toast, skipped: done.lastSkipped };
  }
  const status = Number(params.status);
  if (status < 200 || status >= 300) {
    const refused = status === 409 && params.kind !== "run" && params.kind !== "resume";
    const message = String(params.message);
    return { ok: false, toast: refused ? undoRefusal(message) : message, skipped: 0 };
  }
  const skipped = params.kind === "resume" ? 0 : skippedIn(params.body);
  const done = String(params.done);
  return { ok: true, toast: skipped ? `${done}, ${skippedLabel(skipped)}` : done, skipped };
};
