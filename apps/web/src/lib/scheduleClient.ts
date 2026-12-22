import type { Decision, ScheduleInput, ScheduleView } from "@finances/core";
import { deleteJson, getJson, patchJson, postJson } from "../api.ts";

export interface ScheduleClient {
  load(): Promise<ScheduleView>;
  add(entry: ScheduleInput): Promise<string>;
  edit(id: string, fields: ScheduleInput): Promise<string>;
  decide(decisions: Decision[]): Promise<string>;
  remove(id: string): Promise<string>;
  undo(changeId: string): Promise<string[]>;
}

interface Changed {
  changeId: string;
}

const changeOf = async (sent: Promise<Changed>) => (await sent).changeId;

const one = (id: string) => `/api/schedule/${encodeURIComponent(id)}`;

export const liveSchedule: ScheduleClient = {
  load: () => getJson<ScheduleView>("/api/schedule"),
  add: (entry) => changeOf(postJson("/api/schedule", { entries: [entry] })),
  edit: (id, fields) => changeOf(patchJson(one(id), fields)),
  decide: (decisions) => changeOf(postJson("/api/schedule/decide", { decisions })),
  remove: (id) => changeOf(deleteJson(one(id))),
  async undo(changeId) {
    const { skipped = [] } = await postJson<{
      skipped?: { label?: string; entityId: string }[];
    }>(`/api/changes/${changeId}/undo`);
    return [...new Set(skipped.map((row) => row.label ?? row.entityId))];
  },
};
