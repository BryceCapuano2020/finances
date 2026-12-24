import { dayLabel, skippedLabel } from "@finances/views/activity/log";
import type { View } from "./context.ts";

interface Blocker {
  type: string;
  id?: string;
  name: string;
  date: string;
}

interface Answer {
  edits?: number;
  droppable?: boolean;
  blockers?: Blocker[];
  more?: number;
  skipped?: unknown[];
  dropped?: number;
}

const none = { asking: null, confirm: null, blockers: [], more: null };

const counted = (n: number): string => (n === 1 ? "1 edit" : `${n} edits`);

const answerOf = (body: unknown): Answer => {
  if (typeof body !== "string") return {};
  try {
    return (JSON.parse(body) as Answer | null) ?? {};
  } catch {
    return {};
  }
};

export const runUndo: View = (_context, params = {}) => {
  const status = Number(params.status);
  const reply = answerOf(params.body);
  if (status >= 200 && status < 300) {
    const skipped = reply.skipped?.length ?? 0;
    const toast = [
      String(params.done),
      ...(reply.dropped ? [`dropped ${counted(reply.dropped)}`] : []),
      ...(skipped ? [skippedLabel(skipped)] : []),
    ].join(", ");
    return { ...none, ok: true, toast, skipped };
  }
  const refused = { ...none, ok: false, toast: null, skipped: 0 };
  if (!reply.edits) return { ...refused, toast: String(params.message) };
  if (reply.droppable)
    return {
      ...refused,
      asking: `${counted(reply.edits)} would be lost`,
      confirm: { path: String(params.path), body: JSON.stringify({ dropEdits: reply.edits }) },
    };
  return {
    ...refused,
    blockers: (reply.blockers ?? []).map(({ type, id, name, date }) => ({
      type,
      id: id ?? null,
      text: date ? `${name} ${dayLabel(date)}` : name,
    })),
    more: reply.more ? `${reply.more} more` : null,
  };
};
