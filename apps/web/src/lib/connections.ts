export {
  type AgentConnection,
  canWrite,
  capProblem,
  capText,
  connectedLabel,
  earlierSummary,
  endEarlierTitle,
  lastUsedLabel,
  parseCap,
} from "@finances/views/settings/agent-labels";

import type { EarlierConnections } from "@finances/views/settings/agent-labels";

export interface ConsentRequest {
  id: string;
  client_name: string;
  redirect_uri: string;
  write_requested: boolean;
  tool_counts: { read: number; write: number };
  earlier: EarlierConnections | null;
}

export const activityHref = (id: string): string => `#/settings/activity?connection=${id}`;

export const connectRequestId = (pathname: string): string | null =>
  /^\/connect\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
